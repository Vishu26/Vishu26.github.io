"""Serve the simulator and its textures locally with reusable HTTP connections."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


class PreviewHandler(SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def end_headers(self):
        # Source and texture filenames stay stable as the local model is edited.
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()


class PreviewServer(ThreadingHTTPServer):
    request_queue_size = 64


if __name__ == "__main__":
    site = Path(__file__).resolve().parents[1]
    handler = partial(PreviewHandler, directory=str(site))
    with PreviewServer(("127.0.0.1", 4173), handler) as server:
        print("WashU Simulator is running at http://127.0.0.1:4173/", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
