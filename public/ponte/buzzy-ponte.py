#!/usr/bin/env python3
"""
Ponte Buzzy Cost: le o status da impressora 3D (Klipper/Moonraker) na rede da sua casa
e envia para a sua conta do Buzzy Cost, para o app mostrar a impressao em tempo real.

So le: nao comanda, nao pausa e nao altera nada na impressora.
Deixe esta janela aberta (ou o programa rodando) num computador ligado na mesma rede Wi-Fi da impressora.

Uso:  python buzzy-ponte.py            (Windows: de dois cliques no arquivo)
      python buzzy-ponte.py --teste    (mostra o status uma vez, sem enviar)
      python buzzy-ponte.py --impressora 192.168.0.50   (troca o endereco da impressora)
"""
import concurrent.futures
import ipaddress
import json
import os
import socket
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

VERSION = 1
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
LOCAL_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'buzzy-ponte-local.json')


def log(message):
    print(time.strftime('%H:%M:%S'), message, flush=True)


def get_json(url, timeout=5.0):
    with urllib.request.urlopen(urllib.request.Request(url, headers={'Accept': 'application/json'}), timeout=timeout) as response:
        return json.loads(response.read().decode('utf-8'))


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
            estimate = self.estimated_time(filename)
            if progress >= 0.1 and printed > 0:
                remaining = max(0, printed / progress - printed)
            elif estimate:
                remaining = max(0, estimate - printed)
            elif progress > 0.01 and printed > 0:
                remaining = max(0, printed / progress - printed)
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


def send(status):
    body = json.dumps({'bridge_token': CONFIG['token'], 'printer_status': status}).encode('utf-8')
    request = urllib.request.Request(CONFIG['url'].rstrip('/') + '/rest/v1/rpc/buzzy_printer_push', data=body, method='POST', headers={
        'apikey': CONFIG['key'], 'Content-Type': 'application/json', 'Prefer': 'return=minimal'})
    with urllib.request.urlopen(request, timeout=15) as response:
        response.read()


def summary(status):
    state = {'printing': 'imprimindo', 'paused': 'pausada', 'complete': 'concluida', 'cancelled': 'cancelada',
             'error': 'com erro', 'standby': 'parada', 'offline': 'sem resposta'}.get(status['state'], status['state'])
    if status['state'] in ('printing', 'paused'):
        left = status.get('remainingSeconds')
        left = f', faltam {left // 3600} h {left % 3600 // 60} min' if isinstance(left, int) else ''
        return f'{state}: {status.get("file") or "?"} {round(status["progress"] * 100)}%{left}'
    return state


def main():
    args = sys.argv[1:]
    test = '--teste' in args
    if CONFIG == {} or not all(CONFIG.get(name) for name in ('url', 'key', 'token', 'printer')):
        print('Esta ponte nao tem a configuracao da conta. Baixe a ponte pelo app: Impressoras > Acompanhar em tempo real.')
        input('Enter para sair.') if os.name == 'nt' else None
        return 1
    local = load_local()
    host = local.get('host') or CONFIG['printer']
    if '--impressora' in args and args.index('--impressora') + 1 < len(args):
        host = args[args.index('--impressora') + 1]
        local = {'host': host}
        save_local(local)
    hostname = local.get('hostname')
    log(f'Ponte Buzzy Cost para {CONFIG.get("name") or "a impressora"} em {host}. So leitura. Feche a janela para parar.')

    printer = Printer(host)
    last_sent = 0.0
    last_key = None
    failures = 0
    rejected = False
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
                if key != last_key or rejected:
                    log(summary(status))
                last_sent, last_key, rejected = now, key, False
            except urllib.error.HTTPError as error:
                last_sent = now
                if error.code in (401, 403):
                    if not rejected:
                        log('A conta recusou esta ponte. Ela foi desconectada ou trocada por outra no app. Baixe a ponte de novo.')
                    rejected = True
                else:
                    log(f'Nao foi possivel enviar o status (erro {error.code}). Tentando de novo.')
            except Exception:
                log('Sem internet para enviar o status. Tentando de novo.')
        time.sleep(EVERY_PRINTING if printing else EVERY_IDLE)


if __name__ == '__main__':
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        log('Ponte encerrada.')
