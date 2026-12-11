"""Service Bus topology of the example platform: topics, subscriptions and the Function apps on each side."""
import json
import os
import re

ROOT = "terraform/examples/integration_platform/main.tf"


def body_at(text, start):
    depth = 0
    for i in range(start, len(text)):
        if text[i] == "{":
            depth += 1
        elif text[i] == "}":
            depth -= 1
            if depth == 0:
                return text[start + 1:i]
    raise SystemExit(f"unbalanced braces after offset {start}")


def sub_block(text, name):
    m = re.search(rf"\b{name}\s*=\s*\{{", text)
    return body_at(text, m.end() - 1) if m else None


def entries(block):
    """Top-level `key = {...}` entries of a map block."""
    out, i = {}, 0
    for m in re.finditer(r'^\s*"?([\w-]+)"?\s*=\s*\{', block, re.M):
        if m.start() < i:
            continue
        inner = body_at(block, m.end() - 1)
        out[m.group(1)] = inner
        i = m.end() + len(inner)
    return out


ents, rels = {}, []
text = open(ROOT, encoding="utf-8").read() if os.path.exists(ROOT) else ""
for m in re.finditer(r'module\s+"([\w-]+)"\s*\{', text):
    name, body = m.group(1), body_at(text, m.end() - 1)
    topics = sub_block(body, "service_bus_topics")
    if topics is not None:
        ents["namespace"] = {"kind": "service-bus-namespace", "label": name}
        for t in entries(topics):
            ents[f"topic:{t}"] = {"kind": "topic", "label": t}
            rels.append({"from": "namespace", "to": f"topic:{t}", "kind": "contains"})
    sb = sub_block(body, "service_bus")
    if sb is None or "function_app_stack" not in body:
        continue
    app = f"app:{name}"
    ents[app] = {"kind": "function-app", "label": name}
    for t in re.findall(r'^\s*([\w-]+)\s*=', sub_block(sb, "sender_topic_ids") or "", re.M):
        rels.append({"from": app, "to": f"topic:{t}", "kind": "sends to"})
    for s, cfg in entries(sub_block(sb, "subscriptions") or "").items():
        topic = re.search(r'service_bus_topic_ids\["([\w-]+)"\]', cfg)
        flt = re.search(r'sql_filter_query\s*=\s*"([^"]*)"', cfg)
        sid = f"subscription:{s}"
        ents[sid] = {"kind": "subscription", "label": s, "detail": flt.group(1) if flt else "all messages"}
        if topic:
            rels.append({"from": f"topic:{topic.group(1)}", "to": sid, "kind": "delivers to"})
        rels.append({"from": sid, "to": app, "kind": "triggers"})

for r in rels:
    for end in (r["from"], r["to"]):
        ents.setdefault(end, {"kind": "missing", "label": end, "detail": "referenced, not declared"})
print(json.dumps({"entities": ents, "relationships": rels}))
