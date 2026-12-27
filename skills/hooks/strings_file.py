"""The words the hooks and some scripts send a session, kept beside them in
*-strings.csv: key, the case that sends it, text. A blank in braces is filled by
the code that asks. A hook with more than two instructions has a file of its
own; the rest share hook-strings.csv. A hook that prints from the shell reads the
same files through strings_file.sh. A script has a file of its own beside it.

    wording = strings_file.read("idle-prod-strings.csv")       in a hook
    wording("early").format(d=5)
    wording = strings_file.beside(__file__)                    in a script
    wording("clear", paths="`lib/`")

The file is read at the first key asked for, so a hook with nothing to say does
not open it. A hook that informs asks through read, which raises where the words
cannot be read, and the hook then stays silent. A hook that refuses an action
asks through refusal, which never raises, so the action is still refused, in one
plain line that names the key and the file. A script asks through beside, which
never raises either, so it still reports or refuses.

node/test/strings-files.test.mjs names a missing key, a row that nothing asks
for, and a blank a script leaves unfilled, and holds each refusal without its
file.
"""
import os

HERE = os.path.dirname(os.path.abspath(__file__))


def read(name):
    """wording(key): the text under `key` in the strings file `name`."""
    text = {}

    def wording(key):
        if not text:
            import csv
            with open(os.path.join(HERE, name), encoding="utf-8", newline="") as fh:
                text.update((row["key"], row["text"]) for row in csv.DictReader(fh))
        return text[key]

    return wording


def filled(wording, key, blanks):
    """The text under `key` with its blanks filled, or "" where it cannot be
    had. A text asked for with no blanks is returned as it stands, braces
    included."""
    try:
        text = wording(key)
        return text.format(**blanks) if blanks else text
    except Exception:
        return ""


def refusal(name, key, /, **blanks):
    """The text under `key` in the strings file `name` with its blanks filled,
    or a plain line in its place."""
    return filled(read(name), key, blanks) or f"Refused by the {key} hook. Its words could not be read from {name}."


def beside(script):
    """wording(key, blank=value, ...) for the script at the path `script`: the
    text under `key` in <its name>-strings.csv beside it with its blanks
    filled, or a plain line in its place. A list fills its blank as its items
    with a comma between them."""
    name = os.path.splitext(os.path.abspath(script))[0] + "-strings.csv"
    texts = read(name)

    def wording(key, /, **blanks):
        blanks = {k: ", ".join(map(str, v)) if isinstance(v, list) else v for k, v in blanks.items()}
        return filled(texts, key, blanks) or f"{key}: its words could not be read from {name}."

    return wording
