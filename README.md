You can find more detailed information through the following two links.

## Basic Intro

- [Overview](https://docs.primuslabs.xyz/enterprise/zk-tls-sdk/overview)

## Quick Start

- [Quick Start](https://docs.primuslabs.xyz/enterprise/zk-tls-sdk/test)

## Usage: getAllJsonResponse and getPlainResponse

This section describes how to use `getAllJsonResponse` and `getPlainResponse` to read the raw HTTP response bodies collected during attestation. Both APIs require `allJsonResponseFlag` to be enabled first.

### 1. Enable raw response caching

Set `allJsonResponseFlag` to the **string** `'true'` (a boolean `true` will be normalized to `'false'`). It must be set before `toJsonString()` / `sign()`, because the extension reads it from the signed request.

```ts
import { PrimusZKTLS } from "@primuslabs/zktls-js-sdk";

const zktls = new PrimusZKTLS();
await zktls.init(appId, appSecret); // appSecret must stay on the server

const attRequest = zktls.generateRequestParams(templateId, userAddress, {
  allJsonResponseFlag: 'true',
});
// Equivalent: attRequest.setAllJsonResponseFlag('true');

const signedRequest = await zktls.sign(attRequest.toJsonString());
const attestation = await zktls.startAttestation(signedRequest);
```

### 2. Read raw responses

`getAllJsonResponse(requestid)` returns one item per HTTP request, not per field:

```ts
const all = zktls.getAllJsonResponse(attestation.requestid);
// [{ id: '0', keyName: 'purchase_history', content: '<html>...' }, ...]
//
// id      = HTTP request index (string), aligned with zktls-core-sdk
// keyName = the legacy id value (field key), kept for backward compatibility
// content = original response body
```

### 3. Extract a field by path

`getPlainResponse(requestid, index, fieldPath, options?)` — `index` is the HTTP request index, not the field index. A trailing `?` on the path is stripped automatically.

```ts
// JSON path: parsed value, strings returned as-is, others JSON.stringify'd
zktls.getPlainResponse(attestation.requestid, 0, '$.events.score'); // '42'
zktls.getPlainResponse(attestation.requestid, 0, '$.events.name'); // 'Alice'
// raw:true returns the original bytes (use this for hash checks)
zktls.getPlainResponse(attestation.requestid, 0, '$.events.name', { raw: true }); // '"Alice"'

// XPath: returns the original source slice of the matched node
zktls.getPlainResponse(attestation.requestid, 0, '//div[@id="main_content"]');
zktls.getPlainResponse(attestation.requestid, 0, '//div[@id="application_config"]/@data-userinfo');
```

### Limitations

- HTML extraction uses parse5 source offsets and works in both Node and browsers. Supported XPath subset: `//tag`, `//tag[@attr="value"]`, `/@attr`, `*`, and absolute paths. Existential predicates (`[@attr]`), `text()`, `contains()` and positional predicates are not supported and return `''`.
- Line endings are normalized to `\r\n` (same behavior as zktls-core-sdk).
- `SHA256_EX` is a plain SHA-256 of the raw field bytes. `SHA256_WITH_SALT` / `REVEAL_SALTTED_HASH` produce salted hashes, so `sha256Hex(raw)` will not match `attestation.data[keyName]` for those templates.
- Without `allJsonResponseFlag: 'true'`, `getAllJsonResponse()` returns `undefined` and `getPlainResponse()` returns `''`.

