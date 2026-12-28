"""Names for the subtitles a release keeps in a ``Subs`` folder ("Subs/2_English.srt",
"Subs/SDH.eng.HI.srt", "Subs/<episode>/3_French.srt").

Media servers only read subtitles that sit next to the video and start with its name, so these files
are moved there as ``<video>.<title>.<language>.<flags>.<ext>``, the form Jellyfin, Emby and Plex read.
"""

from __future__ import annotations

import re
from collections.abc import Collection, Iterable

SUBS_DIRS = ("Subs", "Sub", "Subtitles", "Subtitle")  # looked up ignoring case
SUBTITLE_EXTENSIONS = frozenset({"srt", "ass", "ssa", "sub", "idx", "sup", "vtt"})

# ISO 639-1 code -> the names and three-letter codes releases use.
_LANGUAGES = {
    "ar": "arabic ara", "bg": "bulgarian bul", "bn": "bengali ben", "ca": "catalan cat", "cs": "czech cze ces",
    "da": "danish dan", "de": "german deutsch ger deu", "el": "greek gre ell", "en": "english eng",
    "es": "spanish espanol castellano spa esp", "et": "estonian est", "eu": "basque baq eus", "fa": "persian farsi per fas",
    "fi": "finnish fin", "fil": "filipino tagalog fil tgl", "fr": "french francais fre fra", "gl": "galician glg",
    "he": "hebrew heb", "hi": "hindi hin", "hr": "croatian hrv", "hu": "hungarian hun", "id": "indonesian ind",
    "is": "icelandic ice isl", "it": "italian italiano ita", "ja": "japanese jpn", "kn": "kannada kan",
    "ko": "korean kor", "lt": "lithuanian lit", "lv": "latvian lav", "mk": "macedonian mac mkd", "ml": "malayalam mal",
    "ms": "malay may msa", "nl": "dutch flemish dut nld", "no": "norwegian bokmal nor nob", "pl": "polish pol",
    "pt": "portuguese por", "ro": "romanian rum ron", "ru": "russian rus", "sk": "slovak slo slk",
    "sl": "slovenian slv", "sr": "serbian srp", "sv": "swedish swe", "ta": "tamil tam", "te": "telugu tel",
    "th": "thai tha", "tr": "turkish tur", "uk": "ukrainian ukr", "ur": "urdu urd", "vi": "vietnamese vie",
    "zh": "chinese mandarin cantonese chi zho",
}  # fmt: skip
_CODE = {word: code for code, words in _LANGUAGES.items() for word in (code, *words.split())}
_FLAGS = {"forced": "forced", "foreign": "forced", "sdh": "sdh", "cc": "cc", "default": "default"}
_WORD = re.compile(r"[^\W_]+")
_NUMBERS = re.compile(r"(\d+)")
# Words worth keeping as the track's title: they tell two subtitles of one language apart.
_VARIANTS = frozenset(["latin", "american", "european", "castilian", "canadian", "parisian", "simplified", "traditional", "commentary", "signs", "songs"])


def language_tag(stem: str) -> str:
    """``.<title>.<language>.<flags>`` read from a subtitle's name, or "" when it names no language."""
    words = [w for w in _WORD.findall(stem) if not w.isdigit()]
    language: str | None = None
    flags: list[str] = []
    title: list[str] = []
    for word in words:
        low = word.lower()
        code = _CODE.get(low)
        if low in _FLAGS:
            flags.append(_FLAGS[low])
        elif low == "hi" and (language is not None or "sdh" in flags):
            flags.append("sdh")  # "SDH.eng.HI": hearing impaired, not Hindi
        elif code is not None and (language is None or language == code):
            language = code
        elif low in _VARIANTS or low in {"brazilian", "brazil", "br"}:
            title.append(word)
    if language is None:
        return ""
    regional = [w for w in title if w.lower() not in _VARIANTS]
    if language == "pt" and regional:
        language = "pt-BR"
    head = [" ".join(w for w in title if w not in regional)] if len(title) > len(regional) else []
    return "".join(f".{part}" for part in (*head, language, *dict.fromkeys(flags)))


def suffixes(names: Iterable[str], taken: Collection[str] = ()) -> dict[str, str]:
    """File name -> what follows the video's name, unique within ``names`` and ``taken`` ("Subs/2_English.srt"
    and "Subs/3_English.srt" become ".en.srt" and ".2.en.srt"). The files of a VobSub pair (.idx + .sub)
    keep the same name."""
    used = {t.lower() for t in taken}
    by_stem: dict[str, list[str]] = {}
    for name in sorted(names, key=lambda n: [int(p) if p.isdigit() else p for p in _NUMBERS.split(n.lower())]):
        by_stem.setdefault(name.rsplit(".", 1)[0], []).append(name)
    out: dict[str, str] = {}
    for stem, files in by_stem.items():
        tag, n = language_tag(stem), 1
        while True:
            found = {f: f"{f'.{n}' if n > 1 else ''}{tag}.{f.rsplit('.', 1)[1].lower()}" for f in files}
            if not used.intersection(found.values()):
                break
            n += 1
        used.update(v.lower() for v in found.values())
        out.update(found)
    return out
