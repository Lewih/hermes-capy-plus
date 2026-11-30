"""Capy Plus — Hermes plugin.

On load it makes sure the pet sprite is in ``<HERMES_HOME>/pets/capy-plus`` (and refreshes it
after ``hermes plugins update``), wearing the seasonal hat for today's date (``hermes capy season``). It adds ``hermes capy …`` and ``/capy``. The speech-bubble
reactions live in ``desktop/plugin.js``.
"""

from __future__ import annotations

import logging
import random

from . import capy_install

logger = logging.getLogger(__name__)

LINES = ["*munch munch*", "cache hit!", "all chill here", "squeak", "we vibe", "patience is a build step"]


def _select() -> str:
    from hermes_cli.config import load_config, save_config

    capy_install.sync()
    cfg = load_config()
    pet = cfg.setdefault("display", {}).setdefault("pet", {})
    pet.update(slug=capy_install.SLUG, enabled=True)
    save_config(cfg)
    return f"Capy Plus is now your pet (display.pet.slug={capy_install.SLUG})."


def _status() -> str:
    from hermes_cli.config import load_config

    dest = capy_install.default_pets_dir() / capy_install.SLUG
    pet = (load_config().get("display") or {}).get("pet") or {}
    active = pet.get("slug") == capy_install.SLUG and bool(pet.get("enabled"))
    return "\n".join([
        f"installed: {'yes' if capy_install.is_current(dest) else 'no / outdated'} ({dest})",
        f"active:    {'yes' if active else 'no — run: hermes capy select'}",
        _season_line(),
    ])


def _season_line() -> str:
    pref = capy_install.load_pref()
    look = capy_install.LOOKS[capy_install.resolve(pref)]
    return f"season:    {pref} — wearing the {look} (hermes capy season {'|'.join(capy_install.CHOICES)})"


def _season(choice: str | None = None) -> str:
    if choice:
        if choice not in capy_install.CHOICES:
            return f"unknown season {choice!r}; pick one of: {', '.join(capy_install.CHOICES)}"
        capy_install.save_pref(choice)
        capy_install.sync()
    return _season_line()


def _install() -> str:
    dest, changed, _ = capy_install.sync(force=True)
    return f"{'installed' if changed else 'up to date'}: {dest}"


def _say() -> str:
    return f"🦫 {random.choice(LINES)}"


# `hermes capy <name>` and `/capy <name>` (minus install): name -> (help, handler(choice)).
COMMANDS = {
    "select": ("Install (if needed) and make Capy Plus the active pet", lambda _: _select()),
    "install": ("Reinstall the pet files", lambda _: _install()),
    "status": ("Show install / active state", lambda _: _status()),
    "say": ("Ask the capybara for wisdom", lambda _: _say()),
    "season": ("Seasonal hat: auto (by date, default), off, or a fixed season", _season),
}
SLASH = [name for name in COMMANDS if name != "install"]


def _cli(args) -> None:
    sub = getattr(args, "capy_command", None) or "status"
    print(COMMANDS[sub][1](getattr(args, "choice", None)))


def _setup(parser) -> None:
    subs = parser.add_subparsers(dest="capy_command")
    parsers = {name: subs.add_parser(name, help=help_) for name, (help_, _) in COMMANDS.items()}
    parsers["season"].add_argument("choice", nargs="?", choices=capy_install.CHOICES, help="omit to show the current look")
    parser.set_defaults(func=_cli)


def _slash(raw: str) -> str:
    name, *rest = (raw or "").split() or ["say"]
    return COMMANDS[name if name in SLASH else "say"][1]((rest or [None])[0])


def register(ctx) -> None:
    try:
        dest, changed, season = capy_install.sync()  # refresh + today's seasonal hat (per `hermes capy season`)
        if changed:
            logger.info("capy-plus: pet installed/updated at %s (season: %s)", dest, season or "none")
    except Exception as exc:  # never break Hermes over a mascot
        logger.warning("capy-plus: could not install pet: %s", exc)
    ctx.register_cli_command(name="capy", help="Capy Plus pet", setup_fn=_setup, handler_fn=_cli)
    ctx.register_command("capy", handler=_slash, description=f"Capy Plus: /capy [{'|'.join(SLASH)} [{'|'.join(capy_install.CHOICES)}]]")
