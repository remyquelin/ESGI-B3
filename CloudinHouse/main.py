import json
import sqlite3
import threading
from pathlib import Path

from bs4 import BeautifulSoup
import certifi
import requests
import typer

app = typer.Typer(help="Télécharge des flux RSS en parallèle sur macOS et les enregistre dans SQLite.")


def init_db(db_path: Path) -> sqlite3.Connection:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(db_path)
    with conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS articles (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                link TEXT NOT NULL UNIQUE,
                source TEXT NOT NULL
            )
            """
        )
    return conn


def parse_feed(xml_content: str, source_url: str) -> list[tuple[str, str, str]]:
    soup = BeautifulSoup(xml_content, "xml")
    items = soup.find_all(["item", "entry"])
    parsed: list[tuple[str, str, str]] = []

    for item in items:
        title_tag = item.find("title")
        link_tag = item.find("link")

        title = title_tag.get_text(strip=True) if title_tag else ""
        link = ""
        if link_tag:
            link = link_tag.get_text(strip=True) or (link_tag.get("href") or "").strip()

        if title and link:
            parsed.append((title, link, source_url))

    return parsed


def fetch_feed(
    url: str,
    semaphore: threading.Semaphore,
    results: list[tuple[str, str, str]],
    results_lock: threading.Lock,
    timeout: float = 10.0,
) -> None:
    with semaphore:
        try:
            response = requests.get(
                url,
                timeout=timeout,
                verify=certifi.where(),
                headers={"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X) RSS-Workshop-Bot"},
            )
            response.raise_for_status()
            articles = parse_feed(response.text, url)

            with results_lock:
                results.extend(articles)

            typer.echo(f"[OK] {url} -> {len(articles)} éléments trouvés")
        except requests.RequestException as exc:
            typer.echo(f"[ERREUR] {url} -> {exc}", err=True)


def save_articles(conn: sqlite3.Connection, articles: list[tuple[str, str, str]]) -> int:
    before = conn.total_changes
    with conn:
        conn.executemany(
            """
            INSERT OR IGNORE INTO articles (title, link, source)
            VALUES (?, ?, ?)
            """,
            articles,
        )
    return conn.total_changes - before


@app.command()
def run(
    sources_file: Path = typer.Option(
        Path("~/workshop5/sources.json"),
        help="Chemin du fichier JSON contenant les URLs RSS.",
    ),
    db_file: Path = typer.Option(
        Path("~/workshop5/articles.db"),
        help="Chemin de la base SQLite.",
    ),
    max_concurrency: int = typer.Option(3, min=1, help="Nombre maximum de téléchargements simultanés."),
    timeout: float = typer.Option(10.0, min=0.5, help="Timeout réseau par requête en secondes."),
) -> None:
    """Lit sources.json, télécharge les flux en parallèle avec un sémaphore et enregistre en SQLite."""
    resolved_sources = sources_file.expanduser()
    resolved_db = db_file.expanduser()

    if not resolved_sources.exists():
        typer.echo(f"Fichier introuvable : {resolved_sources}", err=True)
        raise typer.Exit(code=1)

    urls = json.loads(resolved_sources.read_text(encoding="utf-8"))
    if not isinstance(urls, list) or not all(isinstance(u, str) for u in urls):
        typer.echo("Le fichier JSON doit contenir une liste d'URLs (chaînes de caractères).", err=True)
        raise typer.Exit(code=1)

    semaphore = threading.Semaphore(max_concurrency)
    results: list[tuple[str, str, str]] = []
    results_lock = threading.Lock()
    threads: list[threading.Thread] = []

    for url in urls:
        t = threading.Thread(
            target=fetch_feed,
            args=(url, semaphore, results, results_lock, timeout),
        )
        t.start()
        threads.append(t)

    for t in threads:
        t.join()

    conn = init_db(resolved_db)
    try:
        inserted_count = save_articles(conn, results)
    finally:
        conn.close()

    typer.echo(f"Terminé : {inserted_count} nouvel(le)s article(s) ajouté(s) dans {resolved_db}.")


if __name__ == "__main__":
    app()
