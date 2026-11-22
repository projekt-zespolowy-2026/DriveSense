#!/usr/bin/env python3
"""Synchronizuje etykiety GitHub z manifestem .github/labels.yml.

Tryby:
  --validate   tylko sprawdź manifest (bez sieci)
  --check      porównaj z GitHubem; kod 1 przy braku/rozjeździe
  --apply      utwórz/zaktualizuj etykiety (idempotentnie)
"""

from __future__ import annotations

import argparse
import json
import os
import re
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any, NoReturn

try:
    import yaml
except ImportError:
    raise SystemExit(
        "Brak PyYAML. Zainstaluj: python3 -m pip install -r scripts/requirements.txt"
    )

API_ROOT = "https://api.github.com"
REPO_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_MANIFEST = REPO_ROOT / ".github" / "labels.yml"
NAME_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,49}$")
COLOR_RE = re.compile(r"^[0-9a-fA-F]{6}$")


def fail(message: str) -> NoReturn:
    raise SystemExit(message)


def load_manifest(path: Path) -> list[dict[str, str]]:
    try:
        raw = yaml.safe_load(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        fail(f"Nie znaleziono manifestu: {path}")
    except yaml.YAMLError as exc:
        fail(f"Błąd YAML w {path}: {exc}")

    if not isinstance(raw, list) or not raw:
        fail(f"{path}: oczekiwano niepustej listy etykiet")

    labels: list[dict[str, str]] = []
    seen: set[str] = set()
    for number, item in enumerate(raw, 1):
        if not isinstance(item, dict):
            fail(f"{path}:{number}: oczekiwano mapy z name/color/description")
        name = item.get("name")
        color = str(item.get("color", "")).removeprefix("#")
        description = item.get("description")
        if not isinstance(name, str) or not NAME_RE.fullmatch(name):
            fail(f"{path}:{number}: nieprawidłowa nazwa: {name!r}")
        key = name.lower()
        if key in seen:
            fail(f"{path}:{number}: duplikat nazwy: {name}")
        if not COLOR_RE.fullmatch(color):
            fail(f"{path}:{number}: nieprawidłowy kolor: {color!r}")
        if not isinstance(description, str) or len(description) > 100:
            fail(f"{path}:{number}: opis musi mieć <= 100 znaków")
        seen.add(key)
        labels.append(
            {"name": name, "color": color.upper(), "description": description}
        )
    return labels


def request(
    method: str,
    path: str,
    token: str,
    payload: dict[str, Any] | None = None,
) -> tuple[int, Any]:
    data = None if payload is None else json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(f"{API_ROOT}{path}", data=data, method=method)
    req.add_header("Authorization", f"Bearer {token}")
    req.add_header("Accept", "application/vnd.github+json")
    req.add_header("X-GitHub-Api-Version", "2022-11-28")
    req.add_header("User-Agent", "projekt-zespolowy-label-sync")
    if data is not None:
        req.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(req, timeout=30) as response:
            body = response.read()
            return response.status, json.loads(body) if body else None
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", "replace")
        if exc.code == 404:
            return 404, None
        fail(f"{method} {path} -> HTTP {exc.code}: {body}")
    except urllib.error.URLError as exc:
        fail(f"{method} {API_ROOT}{path} -> błąd sieci: {exc.reason}")


def fetch_remote(repo: str, token: str) -> dict[str, dict[str, Any]]:
    labels: dict[str, dict[str, Any]] = {}
    page = 1
    while True:
        status, data = request(
            "GET", f"/repos/{repo}/labels?per_page=100&page={page}", token
        )
        if status != 200 or not isinstance(data, list):
            fail(
                f"Nie mogę odczytać etykiet {repo} (HTTP {status}). "
                "Sprawdź token, uprawnienie Issues: read/write i dostęp do repo."
            )
        for item in data:
            labels[item["name"].lower()] = item
        if len(data) < 100:
            return labels
        page += 1


def signature(label: dict[str, Any]) -> tuple[str, str, str]:
    color = str(label.get("color") or "").removeprefix("#").lower()
    return (str(label.get("name") or ""), color, str(label.get("description") or ""))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--validate", action="store_true", help="tylko waliduj manifest")
    mode.add_argument("--check", action="store_true", help="porównaj z GitHubem")
    mode.add_argument("--apply", action="store_true", help="utwórz/zaktualizuj etykiety")
    parser.add_argument("--repo", default=os.environ.get("GITHUB_REPOSITORY"))
    parser.add_argument("--manifest", type=Path, default=DEFAULT_MANIFEST)
    parser.add_argument("--dry-run", action="store_true", help="z --apply: tylko plan")
    args = parser.parse_args()

    if args.dry_run and not args.apply:
        fail("--dry-run działa tylko z --apply")

    labels = load_manifest(args.manifest)
    if args.validate:
        print(f"OK: {len(labels)} etykiet w {args.manifest}")
        return 0

    if not args.repo or args.repo.count("/") != 1:
        fail("Podaj --repo owner/name albo ustaw GITHUB_REPOSITORY")
    token = os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN")
    if not token:
        fail("Ustaw GITHUB_TOKEN (classic: repo; fine-grained: Issues write)")

    remote = fetch_remote(args.repo, token)
    missing: list[dict[str, str]] = []
    changed: list[dict[str, str]] = []
    for label in labels:
        current = remote.get(label["name"].lower())
        if current is None:
            missing.append(label)
        elif signature(current) != signature(label):
            changed.append(label)

    manifest_keys = {label["name"].lower() for label in labels}
    extra = sorted(
        item["name"] for key, item in remote.items() if key not in manifest_keys
    )

    if args.check:
        for label in missing:
            print(f"BRAK     {label['name']}")
        for label in changed:
            current = remote[label["name"].lower()]
            print(f"ROZJAZD  {label['name']}: {signature(current)} -> {signature(label)}")
        if extra:
            print("INFO     poza manifestem (nie usuwam): " + ", ".join(extra))
        if missing or changed:
            print(f"NIE OK: brak={len(missing)}, rozjazd={len(changed)}")
            return 1
        print(f"OK: {len(labels)} etykiet zgodnych z manifestem")
        return 0

    created = updated = unchanged = 0
    for label in labels:
        current = remote.get(label["name"].lower())
        if current is None:
            if args.dry_run:
                print(f"CREATE   {label['name']}")
            else:
                status, _ = request(
                    "POST",
                    f"/repos/{args.repo}/labels",
                    token,
                    {
                        "name": label["name"],
                        "color": label["color"],
                        "description": label["description"],
                    },
                )
                if status != 201:
                    fail(f"POST {label['name']} -> HTTP {status}")
                print(f"CREATE   {label['name']}")
            created += 1
        elif signature(current) != signature(label):
            if args.dry_run:
                print(f"UPDATE   {label['name']}")
            else:
                payload: dict[str, Any] = {
                    "color": label["color"],
                    "description": label["description"],
                }
                if current["name"] != label["name"]:
                    payload["new_name"] = label["name"]
                encoded = urllib.parse.quote(current["name"], safe="")
                status, _ = request(
                    "PATCH",
                    f"/repos/{args.repo}/labels/{encoded}",
                    token,
                    payload,
                )
                if status != 200:
                    fail(f"PATCH {label['name']} -> HTTP {status}")
                print(f"UPDATE   {label['name']}")
            updated += 1
        else:
            print(f"OK       {label['name']}")
            unchanged += 1

    print(
        f"Podsumowanie: utworzono={created}, zaktualizowano={updated}, "
        f"bez zmian={unchanged}"
    )
    if extra:
        print("Poza manifestem (nie usuwam): " + ", ".join(extra))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
