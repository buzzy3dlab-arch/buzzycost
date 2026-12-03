import { parseSlicerPrint } from './slicer-print';

async function imageCanvas(file: File) {
  const allowed = file.type ? /^image\/(?:png|jpeg|webp)$/.test(file.type) : /\.(?:png|jpe?g|webp)$/i.test(file.name);
  if (!allowed || !file.size || file.size > 20_000_000) {
    throw new Error('Escolha um print em PNG, JPEG ou WebP de até 20 MB.');
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    try {
      await image.decode();
    } catch {
      throw new Error('Não foi possível abrir esse print. Escolha outra imagem.');
    }
    const scale = Math.min(1, 2800 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('O navegador não conseguiu preparar a imagem.');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function readSlicerImage(file: File, signal: AbortSignal, onProgress: (percent: number) => void) {
  const canvas = await imageCanvas(file);
  signal.throwIfAborted();
  const { createWorker, OEM, PSM } = await import('tesseract.js');
  signal.throwIfAborted();

  let rejectReading!: (reason: unknown) => void;
  const interrupted = new Promise<never>((_, reject) => { rejectReading = reject; });
  const abort = () => rejectReading(signal.reason);
  signal.addEventListener('abort', abort, { once: true });
  const timeout = window.setTimeout(() => rejectReading(new Error('A leitura demorou demais. Tente um print recortado no resumo.')), 60_000);
  let stopped = false;
  let worker: Awaited<ReturnType<typeof createWorker>> | undefined;
  try {
    const start = createWorker(['por', 'eng'], OEM.LSTM_ONLY, {
      workerPath: '/ocr/worker.min.js', workerBlobURL: false,
      corePath: '/ocr/tesseract-core-lstm.wasm.js', langPath: '/ocr',
      errorHandler: () => rejectReading(new Error('Não foi possível ler o print. Tente outra imagem.')),
      logger: ({ status, progress }) => {
        if (!stopped && status === 'recognizing text') onProgress(Math.round(progress * 100));
      }
    }).then(async started => {
      if (stopped) await started.terminate();
      else worker = started;
      return started;
    });
    const reader = await Promise.race([start, interrupted]);
    await Promise.race([reader.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT }), interrupted]);
    const { data } = await Promise.race([reader.recognize(canvas), interrupted]);
    return parseSlicerPrint(data.text);
  } finally {
    stopped = true;
    window.clearTimeout(timeout);
    signal.removeEventListener('abort', abort);
    await worker?.terminate();
  }
}
