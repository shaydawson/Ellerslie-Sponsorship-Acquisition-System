#!/usr/bin/env python3
"""
Bulk email scraper for lead websites.
Reads tmp/email-input.json
Writes progress to tmp/email-status.json
Writes results to tmp/email-output.json
"""
import json, re, time, sys
from pathlib import Path
from urllib.parse import urlparse, urljoin

TMP = Path(__file__).parent.parent / "tmp"
INPUT_FILE  = TMP / "email-input.json"
STATUS_FILE = TMP / "email-status.json"
OUTPUT_FILE = TMP / "email-output.json"

EMAIL_RE  = re.compile(r'\b[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}\b')
MAILTO_RE = re.compile(r'mailto:([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})', re.I)
HREF_RE   = re.compile(r'href=["\']([^"\']+)["\']', re.I)

JUNK_DOMAINS = {
    "example.com", "sentry.io", "wixpress.com", "squarespace.com", "shopify.com",
    "wordpress.com", "w3schools.com", "schema.org", "yourdomain.com", "domain.com",
    "email.com", "test.com", "placeholder.com", "acme.com", "company.com",
    "yoursite.com", "website.com", "mail.com", "gmail.com", "hotmail.com",
}
JUNK_PREFIXES = ("noreply", "no-reply", "donotreply", "mailer-daemon", "bounce", "postmaster", "spam", "abuse")

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/122.0.0.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-NZ,en;q=0.9",
}

# Fixed slug fallbacks — tried if homepage link discovery finds nothing
FALLBACK_PATHS = [
    "/contact", "/contact-us", "/contacts", "/contact-us.html", "/contact.html",
    "/about", "/about-us", "/about-us.html", "/about.html",
    "/team", "/our-team", "/meet-the-team", "/staff", "/people",
    "/get-in-touch", "/reach-us", "/reach-out", "/enquire", "/enquiry",
    "/info", "/hello", "/say-hello", "/connect",
]

# Keywords that suggest a link leads to a contact/about page
CONTACT_KEYWORDS = [
    "contact", "about", "team", "staff", "people", "enquir", "reach",
    "get-in-touch", "get in touch", "hello", "connect", "touch",
]


def is_junk(email: str) -> bool:
    e = email.lower()
    domain = e.split("@")[-1]
    if domain in JUNK_DOMAINS:
        return True
    local = e.split("@")[0]
    return any(local.startswith(p) for p in JUNK_PREFIXES)


def normalize(url: str) -> str:
    url = url.strip().rstrip("/")
    if not url.startswith("http"):
        url = "https://" + url
    p = urlparse(url)
    return f"{p.scheme}://{p.netloc}"


def write_status(done: int, total: int, complete: bool = False) -> None:
    TMP.mkdir(exist_ok=True)
    STATUS_FILE.write_text(json.dumps({"done": done, "total": total, "complete": complete}))


def find_emails(html: str) -> set:
    if not html:
        return set()
    # Prefer mailto: links — most reliable signal
    found = set(MAILTO_RE.findall(html))
    # Also regex-scan all text
    found.update(EMAIL_RE.findall(html))
    return {e.lower() for e in found if not is_junk(e)}


def build_session():
    try:
        import requests
        s = requests.Session()
        s.headers.update(HEADERS)
        return s
    except ImportError:
        return None


class UrllibSession:
    def get(self, url, timeout=10, allow_redirects=True):
        import urllib.request

        class R:
            status_code = 0
            text = ""

        try:
            req = urllib.request.Request(url, headers=HEADERS)
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                r = R()
                r.status_code = resp.status
                r.text = resp.read().decode("utf-8", errors="ignore")
                return r
        except Exception:
            return R()


def get_html(url: str, session):
    for attempt_url in _url_variants(url):
        try:
            r = session.get(attempt_url, timeout=10, allow_redirects=True)
            if getattr(r, "status_code", 0) == 200:
                return getattr(r, "text", None)
        except Exception:
            pass
    return None


def _url_variants(url: str):
    """Try https then http."""
    if url.startswith("https://"):
        yield url
        yield "http://" + url[8:]
    elif url.startswith("http://"):
        yield url
        yield "https://" + url[7:]
    else:
        yield url


def find_contact_links(html: str, base: str) -> list[str]:
    """
    Scan the homepage HTML for internal links that look like contact/about pages.
    Returns up to 6 unique URLs, ordered by keyword relevance.
    """
    if not html:
        return []

    base_domain = urlparse(base).netloc
    candidates = []

    for href in HREF_RE.findall(html):
        href = href.strip()
        if not href or href.startswith("#") or href.startswith("mailto:") or href.startswith("tel:"):
            continue

        # Build absolute URL
        try:
            full = urljoin(base + "/", href)
        except Exception:
            continue

        # Must be same domain
        if urlparse(full).netloc != base_domain:
            continue

        path_lower = urlparse(full).path.lower()
        full_lower = full.lower()

        if any(kw in path_lower or kw in full_lower for kw in CONTACT_KEYWORDS):
            if full not in candidates:
                candidates.append(full)

        if len(candidates) >= 10:
            break

    # Sort — contact pages first, about pages second
    def rank(u):
        p = urlparse(u).path.lower()
        if "contact" in p:
            return 0
        if "about" in p or "team" in p or "staff" in p:
            return 1
        return 2

    return sorted(set(candidates), key=rank)[:6]


def scrape_website(website: str, session) -> list[str]:
    try:
        base = normalize(website)
    except Exception:
        return []

    # 1. Fetch homepage
    homepage_html = get_html(base + "/", session)
    emails = find_emails(homepage_html)
    if emails:
        return sorted(emails)[:5]

    # 2. Find internal contact/about links and follow them
    contact_links = find_contact_links(homepage_html or "", base)
    for link in contact_links:
        html = get_html(link, session)
        emails = find_emails(html)
        if emails:
            return sorted(emails)[:5]

    # 3. Fallback: try fixed slug list (catches sites not linked from homepage)
    tried = {base + "/", *(l for l in contact_links)}
    for path in FALLBACK_PATHS:
        url = base + path
        if url in tried:
            continue
        tried.add(url)
        html = get_html(url, session)
        emails = find_emails(html)
        if emails:
            return sorted(emails)[:5]

    return []


def main() -> None:
    if not INPUT_FILE.exists():
        sys.exit("No input file found")

    leads = json.loads(INPUT_FILE.read_text())
    total = len(leads)
    results = []

    write_status(0, total)

    session = build_session() or UrllibSession()

    for i, lead in enumerate(leads):
        website = (lead.get("website") or "").strip()
        emails: list[str] = []

        if website:
            try:
                emails = scrape_website(website, session)
            except Exception:
                pass

        results.append({
            "lead_id": lead["id"],
            "business_name": lead.get("business_name", ""),
            "website": website,
            "emails": emails,
        })

        write_status(i + 1, total)
        OUTPUT_FILE.write_text(json.dumps(results))
        time.sleep(0.2)

    write_status(total, total, complete=True)


if __name__ == "__main__":
    main()
