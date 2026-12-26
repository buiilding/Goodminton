"""Selectively extract Figshare ZIP members using verified HTTP byte ranges.

Never downloads the full archive implicitly. ZipFile checks decompressed CRCs.
Raw data stays in ignored data/mocap; reruns reuse complete extracted files.
"""

import argparse
import io
import json
from pathlib import Path
import shutil
import zipfile
import requests
import os
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

ARCHIVES = {"docs": 44974654, "part2": 44974657}


class RemoteFile(io.RawIOBase):
    def __init__(self, url):
        self.session = requests.Session()
        self.session.mount(
            "https://",
            HTTPAdapter(
                max_retries=Retry(
                    total=5,
                    backoff_factor=1,
                    status_forcelist=[429, 500, 502, 503, 504],
                )
            ),
        )
        r = self.session.get(
            url,
            headers={"Range": "bytes=0-0", "Accept-Encoding": "identity"},
            timeout=90,
            stream=True,
        )
        if r.status_code != 206 or "Content-Range" not in r.headers:
            r.close()
            raise RuntimeError(
                "Server did not honor Range; refusing full archive download"
            )
        self.url = url
        self.size = int(r.headers["Content-Range"].split("/")[-1])
        r.close()
        self.pos = 0
        self.cache_start = -1
        self.cache = b""

    def seekable(self):
        return True

    def readable(self):
        return True

    def tell(self):
        return self.pos

    def seek(self, offset, whence=0):
        self.pos = (
            offset
            if whence == 0
            else self.pos + offset
            if whence == 1
            else self.size + offset
        )
        if self.pos < 0:
            raise ValueError("Negative seek")
        return self.pos

    def read(self, n=-1):
        n = self.size - self.pos if n < 0 else min(n, self.size - self.pos)
        if n <= 0:
            return b""
        if not (
            self.cache_start <= self.pos
            and self.pos + n <= self.cache_start + len(self.cache)
        ):
            end = min(self.size - 1, self.pos + max(n, 16 * 1024**2) - 1)
            if os.environ.get("MOCAP_FETCH_VERBOSE"):
                print(f"Fetching bytes {self.pos}-{end}", flush=True)
            # Figshare's S3 redirect expires in ten seconds: resolve each range
            # afresh, and avoid reusing a cached expired redirect.
            r = self.session.get(
                self.url,
                headers={
                    "Range": f"bytes={self.pos}-{end}",
                    "Accept-Encoding": "identity",
                },
                timeout=30,
                stream=True,
            )
            expected = f"bytes {self.pos}-{end}/{self.size}"
            try:
                r.raise_for_status()
                # Inspect headers BEFORE reading any body. A server that stops
                # honoring Range must not trigger a multi-gigabyte download.
                if r.status_code != 206 or r.headers.get("Content-Range") != expected:
                    raise RuntimeError(
                        f"Invalid byte-range response: {r.headers.get('Content-Range')}; expected {expected}"
                    )
                chunks, received = [], 0
                for chunk in r.iter_content(1024**2):
                    received += len(chunk)
                    if received > end - self.pos + 1:
                        raise RuntimeError("Range body exceeded requested length")
                    chunks.append(chunk)
                if received != end - self.pos + 1:
                    raise RuntimeError("Incomplete byte range")
                self.cache_start, self.cache = self.pos, b"".join(chunks)
            finally:
                r.close()
        start = self.pos - self.cache_start
        self.pos += n
        return self.cache[start : start + n]

    def close(self):
        if hasattr(self, "session"):
            self.session.close()
        super().close()


def fetch(archive, dest, match, listing=False):
    dest = Path(dest).resolve()
    dest.mkdir(parents=True, exist_ok=True)
    with (
        RemoteFile(
            f"https://ndownloader.figshare.com/files/{ARCHIVES[archive]}"
        ) as remote,
        zipfile.ZipFile(remote) as z,
    ):
        entries = [
            i
            for i in z.infolist()
            if not i.is_dir()
            and (not match or any(m.lower() in i.filename.lower() for m in match))
        ]
        for i in entries:
            print(f"{i.file_size:>12} {i.compress_size:>12} {i.filename}", flush=True)
            if listing:
                continue
            target = (dest / i.filename).resolve()
            if not target.is_relative_to(dest):
                raise ValueError("Unsafe ZIP member")
            if target.exists() and target.stat().st_size == i.file_size:
                continue
            target.parent.mkdir(parents=True, exist_ok=True)
            partial = target.with_name(target.name + ".partial")
            with z.open(i) as source, partial.open("wb") as out:
                shutil.copyfileobj(source, out, 1024**2)
            partial.replace(target)
        (dest / f"{archive}-members.json").write_text(
            json.dumps(
                [
                    {"name": i.filename, "bytes": i.file_size, "crc32": i.CRC}
                    for i in entries
                ],
                indent=2,
            )
        )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("archive", choices=ARCHIVES)
    p.add_argument("--dest", default="data/mocap")
    p.add_argument("--match", action="append", default=[])
    p.add_argument("--list", action="store_true")
    a = p.parse_args()
    if a.archive == "part2" and not a.match and not a.list:
        p.error(
            "Specify --match for Part 2; full-archive extraction is not the default"
        )
    fetch(a.archive, a.dest, a.match, a.list)
