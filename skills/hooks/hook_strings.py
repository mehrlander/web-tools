"""The words the hooks send a session, kept beside them in *-strings.csv: key,
the case that sends it, text. A blank in braces is filled by the hook. A hook
with more than two instructions has a file of its own; the rest share
hook-strings.csv. A hook that prints from the shell reads the same files through
hook_strings.sh.

    wording = hook_strings.read("idle-prod-strings.csv")
    wording("early").format(d=5)

The file is read at the first key asked for, so a hook with nothing to say does
not open it. A key the file lacks, or a file that cannot be read, raises, and the
hook then stays silent, as at any failure. node/test/hook-strings.test.mjs names
a missing key, and a row that no hook asks for.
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
