"""US-128.1: the shared helpers behind JSON replies, file names and storage size."""

import os
from pathlib import Path

import pytest
from asterism.common.file_utils import calculate_directory_size, safe_file_name
from asterism.common.json_text import outermost_json_object
from asterism.domains.canvas.exports import file_stem
from asterism.domains.chat.verification import UnreadableReply, json_object
from asterism.domains.data_export.archive import safe_name
from asterism.domains.prompt_templates.coach import CoachFailed, _json_object
from asterism.domains.reflections.draft import DraftFailed as ReflectionDraftFailed
from asterism.domains.reflections.draft import parse_draft
from asterism.domains.study.drafting import DraftFailed
from asterism.domains.study.drafting import json_object as study_json_object


@pytest.mark.parametrize(
    "raw",
    [
        '{"a": 1}',
        '```json\n{"a": 1}\n```',
        'Here you go: {"a": 1} Hope that helps.',
    ],
)
def test_the_outermost_object_is_read_through_fences_and_prose(raw):
    assert outermost_json_object(raw) == {"a": 1}


@pytest.mark.parametrize("raw", ["", "no object here", "} backwards {", "{not json}"])
def test_no_readable_object_gives_none(raw):
    assert outermost_json_object(raw) is None


def test_each_caller_keeps_its_own_error():
    with pytest.raises(UnreadableReply):
        json_object("nothing")
    with pytest.raises(DraftFailed):
        study_json_object("nothing")
    with pytest.raises(CoachFailed):
        _json_object("nothing")
    with pytest.raises(ReflectionDraftFailed):
        parse_draft("nothing")


def test_file_names_keep_their_existing_shape():
    title = '  ..Q3: plan / "draft"?\x00 notes.  '
    assert safe_name(title, "chat") == "Q3 plan draft notes"
    assert file_stem(title) == "Q3 plan draft notes"
    assert safe_name("x" * 120, "chat") == "x" * 80
    assert file_stem("x" * 120) == "x" * 100
    assert safe_name("...", "chat") == "chat"
    assert file_stem("") == "canvas"
    assert safe_file_name("a. . .", "f", max_length=10) == "a"


def test_directory_size_counts_regular_files_and_skips_symlinks(tmp_path: Path):
    (tmp_path / "nested").mkdir()
    (tmp_path / "one.bin").write_bytes(b"x" * 10)
    (tmp_path / "nested" / "two.bin").write_bytes(b"y" * 5)
    os.symlink(tmp_path / "one.bin", tmp_path / "link.bin")
    os.symlink(tmp_path / "nested", tmp_path / "link-dir")

    assert calculate_directory_size(tmp_path) == 15
    assert calculate_directory_size(tmp_path / "missing") == 0
