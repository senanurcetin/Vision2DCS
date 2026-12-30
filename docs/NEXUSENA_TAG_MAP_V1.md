# NEXUSENA Industrial Tag Map v1 — offline, read-only contract

This document specifies the **first conceptual read-only tag-map contract** for the NEXUSENA research demos. Vision2DCS may export it when **every instrument has explicit local review** and the existing tag/classification audit has no blocking errors. It is only a conceptual, manually downloaded JSON file. Neither OT-Sentinel nor Ops-Copilot ingests this file automatically yet.

## JSON shape

```json
{
  "schema": "nexusena.industrial.tag-map.v1",
  "version": 1,
  "mode": "read-only",
  "evidence": "local-human-reviewed-concept",
  "generatedAt": "2026-10-17T10:00:00.000Z",
  "source": {
    "product": "Vision2DCS",
    "projectId": "local-project-id",
    "projectTitle": "Demonstration P&ID"
  },
  "tags": [
    {
      "tag": "PT-101",
      "description": "Pressure transmitter",
      "signalType": "AI",
      "pcs7BlockType": "MonAnL",
      "engineeringUnits": "bar"
    }
  ]
}
```

Files exported before the brand rename use the schema id `nexus.industrial.tag-map.v1`. The contract is the same, and both readers still accept them.

## Compatibility limits (matched to Ops-Copilot v1)

The exporter refuses files its independent reader would reject: maximum **1 MiB UTF-8 JSON**, **2,000 distinct tags**, project IDs 1–128 characters with only ASCII letters/digits/dot/underscore/colon/hyphen, project titles up to 500 characters, description up to 1,000 and engineering units up to 100 characters, and strict canonical UTC ISO timestamps. Control and bidirectional override characters are prohibited in human-readable fields.

The contract is designed for **manual, read-only, local file review** by compatible NEXUSENA tooling. Earlier project notes identify an Ops-Copilot `/developer-tools/nexusena-tag-map` viewer, but Vision2DCS CI **does not independently verify that another application currently exposes this route**. No cross-application connection, vendor handshake or live synchronization is established by exporting JSON.

## Reader requirements

- Treat every imported file as **untrusted**, even if it claims local review. Validate the schema identifier, version, input size, tag syntax/uniqueness, types and origin before use.
- Do not turn an exported tag, or a future link to an alarm/procedure, into an actuator command, PLC/DCS write, setpoint change or automatic maintenance instruction.
- Never infer a sensor reading, plant asset ID, alarm severity or machine-learning similarity from a conceptual tag. These fields are deliberately absent.
- No drawing image, API key, endpoint URL, private connection string, supplier name, estimate or model confidence is included; only the selected project title and reviewed engineering concept fields are exported.
- The local review toggle is not signed, enterprise-authenticated or sufficient to assert a certified engineering acceptance.
- Read-only sharing between these three apps is **future integration**, not yet delivered by exporting a JSON file.

Validation fixtures and deterministic ordering tests live in `services/nexusenaTagMap.test.ts`. Actual vendor PCS 7/ABB import formats remain out of scope and require issue #2.

## Local read-only verification in Vision2DCS

`services/nexusenaTagMapReader.ts` provides a pure offline reader for v1 JSON files. It enforces the 1 MiB byte ceiling, exact known object keys, canonical unique ISA-style tags, field limits, schema version, origin and a strictly read-only evidence declaration. `services/nexusenaTagMapReader.test.ts` exercises round-trips and hostile fixtures. A successful parse **does not establish who reviewed the data**, verify a supplier/import schema, or authorize process-control actions. No network, OT interface or automatic Ops-Copilot synchronization is performed.

## Download byte-exactness

The exporter checks a compact JSON object first, then `serializeNexusenaTagMapV1` validates the exact formatted bytes (including two-space indentation and the final newline) against the same 1 MiB receiver ceiling. The browser's manual NEXUSENA TAG MAP download uses this validated serialization; oversized pretty-printed documents fail closed instead of creating a file the consumer would reject. Offline round-trip and near-boundary cases are tested in `services/nexusenaTagMapReader.test.ts`.
