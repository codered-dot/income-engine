"""Shared deterministic helpers for codered-os.

No network calls, no external packages, no silent fallbacks. Every helper is
plain Python stdlib so the gates run on a zero-spend GitHub runner.
"""
from __future__ import annotations

import hashlib
import json
import re
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[2]


class GateError(Exception):
    """A fail-closed gate error with a machine-readable code."""

    def __init__(self, code: str, message: str, evidence: Any = None):
        super().__init__(message)
        self.code = code
        self.message = message
        self.evidence = evidence

    def as_dict(self) -> dict[str, Any]:
        row: dict[str, Any] = {"code": self.code, "message": self.message}
        if self.evidence is not None:
            row["evidence"] = self.evidence
        return row


def error(code: str, message: str, evidence: Any = None) -> dict[str, Any]:
    row: dict[str, Any] = {"code": code, "message": message}
    if evidence is not None:
        row["evidence"] = evidence
    return row


def result(skill: str, errors: list[dict[str, Any]], evidence: dict[str, Any] | None = None) -> dict[str, Any]:
    return {"skill": skill, "ok": len(errors) == 0, "errors": errors, "evidence": evidence or {}}


def emit(res: dict[str, Any], out_path: str | None = None) -> None:
    text = json.dumps(res, indent=2, sort_keys=True) + "\n"
    if out_path:
        Path(out_path).parent.mkdir(parents=True, exist_ok=True)
        Path(out_path).write_text(text, encoding="utf-8")
    print(text, end="")


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def sha256_text(text: str) -> str:
    return sha256_bytes(text.encode("utf-8"))


def sha256_file(path: str | Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def read_json(path: str | Path) -> Any:
    with open(path, "r", encoding="utf-8") as fh:
        return json.load(fh)


def is_sha256(value: Any) -> bool:
    return isinstance(value, str) and re.fullmatch(r"[0-9a-f]{64}", value) is not None


def is_number(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)


# ---------------------------------------------------------------------------
# Strict JSON Schema (Draft 2020-12 subset used by the codered-os schemas).
# Unsupported keywords fail closed so a schema can never silently weaken.
# ---------------------------------------------------------------------------
SUPPORTED_SCHEMA_KEYS = {
    "$schema", "$id", "$defs", "$ref", "title", "description", "type", "required",
    "properties", "additionalProperties", "enum", "const", "pattern", "minimum",
    "maximum", "exclusiveMinimum", "exclusiveMaximum", "minLength", "maxLength",
    "minItems", "maxItems", "items", "uniqueItems", "anyOf", "oneOf", "allOf", "not",
}


def _resolve_ref(ref: str, root_schema: dict[str, Any]) -> dict[str, Any]:
    if not ref.startswith("#/"):
        raise GateError("SCHEMA_REF_UNSUPPORTED", f"only local $ref is supported: {ref}")
    node: Any = root_schema
    for part in ref[2:].split("/"):
        part = part.replace("~1", "/").replace("~0", "~")
        if not isinstance(node, dict) or part not in node:
            raise GateError("SCHEMA_REF_MISSING", f"$ref target missing: {ref}")
        node = node[part]
    if not isinstance(node, dict):
        raise GateError("SCHEMA_REF_INVALID", f"$ref target is not a schema: {ref}")
    return node


def _type_ok(instance: Any, expected: str) -> bool:
    if expected == "object":
        return isinstance(instance, dict)
    if expected == "array":
        return isinstance(instance, list)
    if expected == "string":
        return isinstance(instance, str)
    if expected == "integer":
        return isinstance(instance, int) and not isinstance(instance, bool)
    if expected == "number":
        return is_number(instance)
    if expected == "boolean":
        return isinstance(instance, bool)
    if expected == "null":
        return instance is None
    return False


def validate_schema(instance: Any, schema: dict[str, Any], *, root: dict[str, Any] | None = None, path: str = "$") -> list[str]:
    """Validate instance against a strict JSON Schema subset.

    Returns a list of error strings. Unsupported schema keywords raise
    GateError (fail-closed).
    """
    if root is None:
        root = schema
    if not isinstance(schema, dict):
        raise GateError("SCHEMA_INVALID", f"{path}: schema must be an object")
    unknown = sorted(set(schema.keys()) - SUPPORTED_SCHEMA_KEYS)
    if unknown:
        raise GateError("SCHEMA_KEYWORD_UNSUPPORTED", f"{path}: unsupported schema keyword(s): {unknown}")
    if "$ref" in schema:
        return validate_schema(instance, _resolve_ref(schema["$ref"], root), root=root, path=path)

    errors: list[str] = []
    if "type" in schema:
        types = schema["type"] if isinstance(schema["type"], list) else [schema["type"]]
        if not any(_type_ok(instance, t) for t in types):
            errors.append(f"{path}: expected type {schema['type']}, got {type(instance).__name__}")
            return errors
    if "const" in schema and instance != schema["const"]:
        errors.append(f"{path}: must equal {schema['const']!r}")
    if "enum" in schema and instance not in schema["enum"]:
        errors.append(f"{path}: {instance!r} not in enum {schema['enum']!r}")
    if isinstance(instance, str):
        if "pattern" in schema and re.search(schema["pattern"], instance) is None:
            errors.append(f"{path}: does not match pattern {schema['pattern']!r}")
        if "minLength" in schema and len(instance) < schema["minLength"]:
            errors.append(f"{path}: length {len(instance)} < minLength {schema['minLength']}")
        if "maxLength" in schema and len(instance) > schema["maxLength"]:
            errors.append(f"{path}: length {len(instance)} > maxLength {schema['maxLength']}")
    if is_number(instance):
        if "minimum" in schema and instance < schema["minimum"]:
            errors.append(f"{path}: {instance} < minimum {schema['minimum']}")
        if "maximum" in schema and instance > schema["maximum"]:
            errors.append(f"{path}: {instance} > maximum {schema['maximum']}")
        if "exclusiveMinimum" in schema and instance <= schema["exclusiveMinimum"]:
            errors.append(f"{path}: {instance} <= exclusiveMinimum {schema['exclusiveMinimum']}")
        if "exclusiveMaximum" in schema and instance >= schema["exclusiveMaximum"]:
            errors.append(f"{path}: {instance} >= exclusiveMaximum {schema['exclusiveMaximum']}")
    if isinstance(instance, list):
        if "minItems" in schema and len(instance) < schema["minItems"]:
            errors.append(f"{path}: {len(instance)} items < minItems {schema['minItems']}")
        if "maxItems" in schema and len(instance) > schema["maxItems"]:
            errors.append(f"{path}: {len(instance)} items > maxItems {schema['maxItems']}")
        if "items" in schema:
            for idx, item in enumerate(instance):
                errors.extend(validate_schema(item, schema["items"], root=root, path=f"{path}[{idx}]"))
        if schema.get("uniqueItems") is True:
            seen: set[str] = set()
            for idx, item in enumerate(instance):
                marker = json.dumps(item, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
                if marker in seen:
                    errors.append(f"{path}: uniqueItems violation at index {idx}")
                seen.add(marker)
    if isinstance(instance, dict):
        for req in schema.get("required", []):
            if req not in instance:
                errors.append(f"{path}: missing required property {req!r}")
        props = schema.get("properties", {})
        for key, value in instance.items():
            if key in props:
                errors.extend(validate_schema(value, props[key], root=root, path=f"{path}.{key}"))
            else:
                addl = schema.get("additionalProperties", True)
                if addl is False:
                    errors.append(f"{path}: additional property {key!r} is not allowed")
                elif isinstance(addl, dict):
                    errors.extend(validate_schema(value, addl, root=root, path=f"{path}.{key}"))
    if "allOf" in schema:
        for sub in schema["allOf"]:
            errors.extend(validate_schema(instance, sub, root=root, path=path))
    if "anyOf" in schema:
        if not any(not validate_schema(instance, sub, root=root, path=path) for sub in schema["anyOf"]):
            errors.append(f"{path}: must match at least one anyOf branch")
    if "oneOf" in schema:
        matches = sum(1 for sub in schema["oneOf"] if not validate_schema(instance, sub, root=root, path=path))
        if matches != 1:
            errors.append(f"{path}: must match exactly one oneOf branch (matched {matches})")
    if "not" in schema and not validate_schema(instance, schema["not"], root=root, path=path):
        errors.append(f"{path}: must not match the 'not' schema")
    return errors


# ---------------------------------------------------------------------------
# Untrusted scraped data boundary: never instructions, always escaped data.
# ---------------------------------------------------------------------------
def wrap_untrusted(text: str, *, source: str = "scraped") -> str:
    """Return an XML-delimited data block. Closing tags and entities are escaped."""
    if not isinstance(text, str):
        raise GateError("UNTRUSTED_NOT_TEXT", "untrusted data must be a string")
    clean_source = re.sub(r"[^a-zA-Z0-9_.-]", "_", source)[:64] or "scraped"
    escaped = (
        text.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
        .replace("'", "&apos;")
    )
    return f'<untrusted_data source="{clean_source}">{escaped}</untrusted_data>'
