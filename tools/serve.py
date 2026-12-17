"""Static dev server with caching disabled.  serve.py <port> <dir>"""
import sys, os, http.server, socketserver, functools
port, root = int(sys.argv[1]), sys.argv[2]
class H(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store'); super().end_headers()
    def log_message(self, *a): pass
H.extensions_map.update({'.webmanifest': 'application/manifest+json', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2', '.glsl': 'text/plain'})
class S(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True; allow_reuse_address = True
print('serving', root, 'on', port, flush=True)
S(('127.0.0.1', port), functools.partial(H, directory=root)).serve_forever()
