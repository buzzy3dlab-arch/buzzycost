#!/usr/bin/python3
"""
Ponte Buzzy Cost: le o status da impressora 3D (Klipper/Moonraker) na rede da sua casa
e envia para a sua conta do Buzzy Cost, para o app mostrar a impressao em tempo real.

So le: nao comanda, nao pausa e nao altera nada na impressora.
Deixe esta janela aberta (ou o programa rodando) num computador ligado na mesma rede Wi-Fi da impressora.

Uso:  python buzzy-ponte.py            (Windows: de dois cliques no arquivo ou rode: py buzzy-ponte.py)
      python buzzy-ponte.py --teste    (mostra o status uma vez, sem enviar)
      python buzzy-ponte.py --impressora 192.168.0.50   (troca o endereco da impressora)
"""
import concurrent.futures
import ipaddress
import json
import os
import re
import socket
import ssl
import sys
import time
import traceback
import urllib.error
import urllib.parse
import urllib.request

VERSION = 3
# Preenchido pelo app ao baixar a ponte. A chave so serve para enviar o status desta impressora.
try:
    CONFIG = json.loads(r'''__BUZZY_CONFIG__''')
except ValueError:
    CONFIG = {}

PORT = 7125
QUERY = ('print_stats', 'virtual_sdcard', 'display_status', 'extruder', 'heater_bed', 'webhooks')
EVERY_PRINTING = 5        # segundos entre leituras durante a impressao
EVERY_IDLE = 15           # segundos entre leituras com a impressora parada
SEND_PRINTING = 10        # envia no maximo a cada 10 s durante a impressao
HEARTBEAT = 60            # envia pelo menos a cada 60 s, para o app saber que a ponte esta ligada
FOLDER = os.path.dirname(os.path.abspath(__file__))
LOCAL_FILE = os.path.join(FOLDER, 'buzzy-ponte-local.json')
LOG_FILE = os.path.join(FOLDER, 'buzzy-ponte-log.txt')
AGENT = f'BuzzyPonte/{VERSION} Python/{sys.version.split()[0]}'


def log(message):
    line = f'{time.strftime("%d/%m %H:%M:%S")} {message}'
    try:
        print(line, flush=True)
    except (OSError, UnicodeError):
        pass
    # A copia em arquivo ajuda a descobrir o que houve depois que a janela fechou.
    try:
        if os.path.exists(LOG_FILE) and os.path.getsize(LOG_FILE) > 300_000:
            os.replace(LOG_FILE, LOG_FILE + '.old')
        with open(LOG_FILE, 'a', encoding='utf-8') as file:
            file.write(line + '\n')
    except OSError:
        pass


def get_json(url, timeout=5.0):
    request = urllib.request.Request(url, headers={'Accept': 'application/json', 'User-Agent': AGENT})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return json.loads(response.read().decode('utf-8'))


def reason(error):
    """O motivo de uma falha de rede, em palavras."""
    inner = getattr(error, 'reason', error)
    if isinstance(inner, ssl.SSLCertVerificationError) or 'CERTIFICATE_VERIFY_FAILED' in str(inner):
        if sys.platform == 'darwin':
            return ('o Python nao tem os certificados de seguranca. No Mac, abra a pasta Aplicativos > Python 3.x '
                    'e de dois cliques em "Install Certificates.command"; depois abra a ponte de novo.')
        return ('o certificado de seguranca da conexao nao foi aceito. Um antivirus ou proxy pode estar '
                'interceptando a internet deste computador.')
    if isinstance(inner, socket.gaierror):
        return 'este computador nao encontrou o endereco da conta (sem internet ou DNS com problema).'
    if isinstance(inner, (socket.timeout, TimeoutError)):
        return 'a conexao demorou demais.'
    if isinstance(inner, ConnectionRefusedError):
        return 'a conexao foi recusada.'
    return f'{type(inner).__name__}: {inner}'


def load_local():
    try:
        with open(LOCAL_FILE, encoding='utf-8') as file:
            value = json.load(file)
            return value if isinstance(value, dict) else {}
    except (OSError, ValueError):
        return {}


def save_local(values):
    try:
        with open(LOCAL_FILE, 'w', encoding='utf-8') as file:
            json.dump(values, file)
    except OSError:
        pass


def printer_info(host, timeout=5.0):
    """Hostname do Klipper se houver um Moonraker em host, senao None."""
    try:
        result = get_json(f'http://{host}:{PORT}/printer/info', timeout).get('result') or {}
        return str(result.get('hostname') or 'impressora')
    except Exception:
        return None


def local_networks():
    """Redes /24 deste computador, para procurar a impressora quando o endereco muda."""
    addresses = set()
    try:
        probe = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        probe.connect(('10.255.255.255', 1))
        addresses.add(probe.getsockname()[0])
        probe.close()
    except OSError:
        pass
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            addresses.add(info[4][0])
    except OSError:
        pass
    networks = []
    for address in addresses:
        ip = ipaddress.ip_address(address)
        if ip.is_private and not ip.is_loopback:
            networks.append(ipaddress.ip_network(f'{address}/24', strict=False))
    return networks


def discover(hostname):
    """Procura na rede local um Moonraker com o mesmo nome (ou o unico que existir)."""
    found = []
    hosts = [str(ip) for network in local_networks() for ip in network.hosts()]
    if not hosts:
        return None
    log(f'Procurando a impressora na rede ({len(hosts)} enderecos)...')
    with concurrent.futures.ThreadPoolExecutor(max_workers=64) as pool:
        for host, name in zip(hosts, pool.map(lambda host: printer_info(host, 0.8), hosts)):
            if name:
                found.append((host, name))
    for host, name in found:
        if hostname and name == hostname:
            return host
    return found[0][0] if len(found) == 1 else None


def file_estimate(filename):
    """Tempo do fatiador escrito no nome do arquivo (Creality Print, Orca): ..._PLA_12h16m30s.gcode."""
    name = re.sub(r'\.(gcode|g|gco|bgcode)$', '', os.path.basename(filename or ''), flags=re.I)
    for part in reversed(re.split(r'[_\s.-]+', name)):
        if re.fullmatch(r'(\d{1,3}d)?(\d{1,3}h)?(\d{1,3}m)?(\d{1,2}s)?', part, re.I) and re.search(r'\d[hm]', part, re.I):
            units = {'d': 86400, 'h': 3600, 'm': 60, 's': 1}
            total = sum(int(amount) * units[unit] for amount, unit in re.findall(r'(\d+)([dhms])', part.lower()))
            return total or None
    return None


def number(value):
    return value if isinstance(value, (int, float)) and value == value else None


class Printer:
    def __init__(self, host):
        self.host = host
        self.estimates = {}
        self.last_job = None

    def estimated_time(self, filename):
        if not filename:
            return None
        if filename not in self.estimates:
            try:
                url = f'http://{self.host}:{PORT}/server/files/metadata?filename={urllib.parse.quote(filename)}'
                self.estimates[filename] = number((get_json(url).get('result') or {}).get('estimated_time'))
            except Exception:
                self.estimates[filename] = None
        return self.estimates[filename]

    def finished_job(self):
        try:
            jobs = (get_json(f'http://{self.host}:{PORT}/server/history/list?limit=1&order=desc').get('result') or {}).get('jobs') or []
            job = jobs[0] if jobs else None
            if job:
                return {'file': job.get('filename'), 'endedAt': number(job.get('end_time')), 'result': job.get('status'),
                        'seconds': number(job.get('print_duration'))}
        except Exception:
            pass
        return None

    def read(self):
        url = f'http://{self.host}:{PORT}/printer/objects/query?' + '&'.join(QUERY)
        objects = (get_json(url).get('result') or {}).get('status') or {}
        stats = objects.get('print_stats') or {}
        webhooks = objects.get('webhooks') or {}
        extruder = objects.get('extruder') or {}
        bed = objects.get('heater_bed') or {}
        state = stats.get('state') or 'standby'
        if webhooks.get('state') not in (None, 'ready'):
            state = 'error'
        filename = stats.get('filename') or None
        printed = number(stats.get('print_duration')) or 0
        # O progresso do fatiador (o mesmo da tela) quando existe; senao, a posicao no arquivo.
        progress = number((objects.get('display_status') or {}).get('progress')) or number((objects.get('virtual_sdcard') or {}).get('progress')) or 0
        remaining = None
        if state in ('printing', 'paused'):
            estimate = self.estimated_time(filename) or file_estimate(filename)
            by_file = printed / progress - printed if progress > 0.01 and printed > 0 else None
            by_slicer = (estimate - printed if printed > 0 else estimate * (1 - progress)) if estimate else None
            if by_slicer is not None and by_file is not None and progress >= 0.1:
                # Comeca pela estimativa do fatiador e passa a confiar no ritmo real conforme a impressao anda.
                remaining = max(0, (1 - progress) * by_slicer + progress * by_file)
            elif by_slicer is not None:
                remaining = max(0, by_slicer)
            elif by_file is not None:
                remaining = max(0, by_file)
        info = stats.get('info') or {}
        status = {
            'state': state, 'file': filename, 'progress': round(min(1, max(0, progress)), 4),
            'printedSeconds': round(printed), 'remainingSeconds': None if remaining is None else round(remaining),
            'layer': number(info.get('current_layer')), 'layers': number(info.get('total_layer')),
            'nozzle': number(extruder.get('temperature')), 'nozzleTarget': number(extruder.get('target')),
            'bed': number(bed.get('temperature')), 'bedTarget': number(bed.get('target')),
            # A mensagem do Klipper so interessa quando ele nao esta pronto (erro, desligamento).
            'message': (stats.get('message') or (webhooks.get('state_message') if state == 'error' else '') or '')[:300] or None,
        }
        if state in ('complete', 'cancelled', 'error'):
            if self.last_job is None or self.last_job.get('file') != filename:
                self.last_job = self.finished_job()
            if self.last_job:
                status['endedAt'] = self.last_job.get('endedAt')
        else:
            self.last_job = None
        for name in ('nozzle', 'nozzleTarget', 'bed', 'bedTarget'):
            if status[name] is not None:
                status[name] = round(status[name], 1)
        return status


class Rejected(Exception):
    """A conta nao aceitou o envio; message diz o motivo e o que fazer."""

    def __init__(self, message, wait=True):
        super().__init__(message)
        self.wait = wait  # so adianta tentar de novo depois de alguem mudar algo


def send(status):
    body = json.dumps({'bridge_token': CONFIG['token'], 'printer_status': status}).encode('utf-8')
    headers = {'apikey': CONFIG['key'], 'Content-Type': 'application/json', 'Prefer': 'return=minimal', 'User-Agent': AGENT}
    if not CONFIG['key'].startswith('sb_'):
        # Chave anon antiga (JWT): o Supabase tambem espera no Authorization.
        headers['Authorization'] = 'Bearer ' + CONFIG['key']
    request = urllib.request.Request(CONFIG['url'].rstrip('/') + '/rest/v1/rpc/buzzy_printer_push', data=body, method='POST',
                                     headers=headers)
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            response.read()
    except urllib.error.HTTPError as error:
        try:
            text = error.read().decode('utf-8', 'replace')[:400]
        except Exception:
            text = ''
        try:
            detail = json.loads(text)
        except ValueError:
            detail = {}
        detail = detail if isinstance(detail, dict) else {}
        code = str(detail.get('code') or '')
        message = str(detail.get('message') or text.strip() or error.reason)
        if code == '42501' and 'Bridge key' in message:
            raise Rejected('A conta recusou esta ponte: ela foi desconectada ou trocada por outra no app. '
                           'Baixe a ponte de novo em Impressoras.')
        if code in ('PGRST202', '42883') or error.code == 404:
            raise Rejected('A conta ainda nao tem a funcao da impressora em tempo real. Aplique no Supabase a migracao '
                           f'20261215120000_buzzy_printer_live.sql. (erro {error.code}: {message})')
        if error.code in (401, 403) and ('apikey' in message.lower() or 'api key' in message.lower() or code.startswith('PGRST3')):
            raise Rejected(f'A conta nao aceitou a chave publica do app (erro {error.code}: {message}). Baixe a ponte de novo.')
        raise Rejected(f'A conta respondeu com erro {error.code}: {message}', wait=error.code < 500)


def summary(status):
    state = {'printing': 'imprimindo', 'paused': 'pausada', 'complete': 'concluida', 'cancelled': 'cancelada',
             'error': 'com erro', 'standby': 'parada', 'offline': 'sem resposta'}.get(status['state'], status['state'])
    if status['state'] in ('printing', 'paused'):
        left = status.get('remainingSeconds')
        left = f', faltam {left // 3600} h {left % 3600 // 60} min' if isinstance(left, int) else ''
        return f'{state}: {status.get("file") or "?"} {round(status["progress"] * 100)}%{left}'
    return state


def pause():
    """No Windows a janela fecha sozinha ao terminar: espera o Enter para a mensagem poder ser lida."""
    if os.name == 'nt' and sys.stdin and sys.stdin.isatty():
        try:
            input('Aperte Enter para fechar.')
        except (EOFError, OSError):
            pass


def check(host):
    """Confere a impressora e a conta ao abrir, e diz em palavras o que funcionou e o que falta."""
    log(f'Ponte Buzzy Cost {VERSION} para {CONFIG.get("name") or "a impressora"}. So leitura. Feche a janela para parar.')
    log(f'Registro desta janela: {LOG_FILE}')
    try:
        result = get_json(f'http://{host}:{PORT}/printer/info').get('result') or {}
        log(f'[ok] Impressora encontrada em {host} ({result.get("hostname") or "Klipper"}, {result.get("state") or "?"}).')
    except Exception as error:
        log(f'[!!] A impressora nao respondeu em {host}: {reason(error)}')
        log('     Confira se a impressora esta ligada, no mesmo Wi-Fi deste computador, e se o endereco esta certo '
            f'(abra http://{host}:{PORT}/printer/info no navegador deste computador). A ponte continua tentando e procura na rede.')


def main():
    args = sys.argv[1:]
    test = '--teste' in args
    if CONFIG == {} or not all(CONFIG.get(name) for name in ('url', 'key', 'token', 'printer')):
        print('Esta ponte nao tem a configuracao da conta. Baixe a ponte pelo app: Impressoras > Acompanhar em tempo real.')
        pause()
        return 1
    local = load_local()
    host = local.get('host') or CONFIG['printer']
    if '--impressora' in args and args.index('--impressora') + 1 < len(args):
        host = args[args.index('--impressora') + 1]
        local = {'host': host}
        save_local(local)
    hostname = local.get('hostname')
    check(host)

    printer = Printer(host)
    last_sent = 0.0
    last_key = None
    failures = 0
    rejected = False
    sent_once = False
    while True:
        try:
            status = printer.read()
            failures = 0
            if not hostname:
                hostname = printer_info(host)
                if hostname:
                    save_local({'host': host, 'hostname': hostname})
        except Exception:
            failures += 1
            status = {'state': 'offline', 'message': f'A impressora nao respondeu em {host}.'}
            if failures in (3, 20) or failures % 120 == 0:
                found = discover(hostname)
                if found and found != host:
                    log(f'Impressora encontrada em {found}.')
                    host = found
                    printer = Printer(host)
                    save_local({'host': host, 'hostname': hostname or printer_info(host)})
                    continue
        status['bridge'] = VERSION
        if test:
            print(json.dumps(status, ensure_ascii=False, indent=2))
            return 0

        now = time.time()
        printing = status['state'] in ('printing', 'paused')
        key = json.dumps({k: status.get(k) for k in ('state', 'file', 'message', 'endedAt')})
        due = (key != last_key or now - last_sent >= HEARTBEAT or (printing and now - last_sent >= SEND_PRINTING))
        if due and not (rejected and now - last_sent < 300):
            try:
                send(status)
                if not sent_once:
                    log('[ok] Status enviado para a conta. Abra o app: o Inicio mostra a impressora ao vivo.')
                    sent_once = True
                if key != last_key or rejected:
                    log(summary(status))
                last_sent, last_key, rejected = now, key, False
            except Rejected as error:
                last_sent = now
                if not error.wait:
                    log(f'[!!] {error} Tentando de novo.')
                elif not rejected:
                    log(f'[!!] {error}')
                    log('     Tentando de novo a cada 5 minutos.')
                rejected = error.wait
            except Exception as error:
                last_sent = now
                log(f'[!!] Nao foi possivel enviar o status: {reason(error)} Tentando de novo.')
        time.sleep(EVERY_PRINTING if printing else EVERY_IDLE)


if __name__ == '__main__':
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        log('Ponte encerrada.')
    except Exception:
        log('[!!] A ponte parou por um erro inesperado:')
        log(traceback.format_exc())
        log('Envie esta mensagem (ou o arquivo buzzy-ponte-log.txt) para o suporte.')
        pause()
        sys.exit(1)
