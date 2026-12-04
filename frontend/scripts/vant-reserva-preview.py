#!/usr/bin/env python3
"""Serve a local VANT demo build for a temporary reservation-preview tunnel."""

import argparse
import functools
import os
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit


class PreviewHandler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript; charset=utf-8'}

    def do_GET(self):
        if self.reject_api():
            return
        super().do_GET()

    def do_HEAD(self):
        if self.reject_api():
            return
        super().do_HEAD()

    def reject_api(self):
        path = urlsplit(self.path).path
        if path == '/api' or path.startswith('/api/'):
            self.send_error(404)
            return True
        return False

    def end_headers(self):
        if urlsplit(self.path).path in ('/', '/index.html', '/sw.js'):
            self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        super().end_headers()


class PreviewServer(ThreadingHTTPServer):
    # Mobile Safari can request dozens of ES modules together on its first visit.
    request_queue_size = 256
    daemon_threads = True


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--dir', required=True, help='Directory containing the demo build')
    parser.add_argument('--port', type=int, default=4888)
    args = parser.parse_args()
    directory = os.path.realpath(args.dir)
    if not os.path.isfile(os.path.join(directory, 'index.html')):
        parser.error('The demo build must contain index.html')
    handler = functools.partial(PreviewHandler, directory=directory)
    with PreviewServer(('127.0.0.1', args.port), handler) as server:
        print('VANT preview at http://127.0.0.1:' + str(server.server_port), flush=True)
        server.serve_forever()


if __name__ == '__main__':
    main()
