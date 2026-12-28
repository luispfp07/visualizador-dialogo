"""Abre o Visualizador de Diálogo neste computador. Só responde a este computador (127.0.0.1)."""
import functools, http.server, os, socket, threading, webbrowser
PORTA = 8770
URL = f'http://localhost:{PORTA}/'

class Pedido(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm',
                      '.json': 'application/json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml'}
    def end_headers(self):
        # deixam a análise usar vários núcleos
        self.send_header('Cross-Origin-Opener-Policy', 'same-origin')
        self.send_header('Cross-Origin-Embedder-Policy', 'credentialless')
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()
    def log_message(self, *a): pass

class Servidor(http.server.ThreadingHTTPServer):
    request_queue_size = 128 # o browser pede dezenas de ficheiros ao mesmo tempo; com os 5 de origem, alguns falhavam

if __name__ == '__main__':
    with socket.socket() as s:
        ocupada = s.connect_ex(('127.0.0.1', PORTA)) == 0
    if ocupada:
        print('O endereço', URL, 'já está em uso: a app já deve estar aberta noutra janela do Terminal.')
        webbrowser.open(URL)
    else:
        pasta = os.path.dirname(os.path.abspath(__file__))
        srv = Servidor(('127.0.0.1', PORTA), functools.partial(Pedido, directory=pasta))
        print('Visualizador de Diálogo aberto em', URL)
        print('Deixa esta janela aberta enquanto usas a app. Para fechar: Ctrl+C.')
        if not os.environ.get('SEM_BROWSER'): threading.Timer(0.5, webbrowser.open, [URL]).start()
        try: srv.serve_forever()
        except KeyboardInterrupt: pass
