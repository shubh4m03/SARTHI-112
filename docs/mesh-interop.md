# SARTHI-112 Mesh card format

Card format for SARTHI-112 Mesh. Source: protestchat/docs/sarthi-card-format.md. Status on the web side: the server does not sign cards yet; signed payloads and /api/keys are planned.

SARTHI-112 Mesh is built on protestchat, an open-source BLE mesh messenger (MIT licence), extended during this hackathon to relay and verify SARTHI-112 cards.

---

# SARTHI-112 signed card format, version 1

Status: **draft, unaudited.** This document is the contract between a SARTHI-112
signer (the SARTHI-112 backend, or `scripts/sign-sarthi-card.mjs` during
development) and any verifier (the SARTHI-112 Mesh app, `src/lib/sarthi-card.ts`).
A signer that follows it byte for byte produces cards the app accepts.

The key words MUST, MUST NOT and SHOULD are used as in RFC 2119.

## 1. Overview

A card is a small, self-contained, signed statement: what to do, the verified
status when it was issued, where it applies, and until when. It is checked
fully offline against public keys bundled in the app. It is not encrypted:
cards are public safety information and every relay reads them.

```
compact = BASE64URL(claims_json_bytes) "." BASE64URL(signature)
```

## 2. Claims

`claims_json_bytes` is a UTF-8 encoded JSON object with exactly these members.
Unknown members MUST cause rejection. Lengths count Unicode code points (as
Python's `len()` does), not bytes.

| Key           | Type    | Required | Rule |
|---------------|---------|----------|------|
| `v`           | integer | yes      | MUST be `1`. |
| `kid`         | string  | yes      | Key id of the signing key. MUST match `^[A-Za-z0-9._-]{1,32}$`. |
| `id`          | string  | yes      | Card id chosen by the issuer, 1 to 64 code points. |
| `action`      | string  | yes      | What the reader should do, 1 to 200 code points. |
| `status`      | string  | yes      | Verified status at the time of issue, 1 to 120 code points. |
| `scope`       | string  | yes      | Where or to whom the card applies, 1 to 200 code points. |
| `issued_at`   | integer | yes      | Unix time in seconds, > 0. |
| `valid_until` | integer | yes      | Unix time in seconds. MUST be > `issued_at` and at most `issued_at + 604800` (7 days). |
| `url`         | string  | no       | Live status page. MUST start with `https://`, contain no whitespace, 1 to 200 code points. Omit the key entirely when absent; never send `null`. |

Integers MUST be JSON integers (no fraction, no exponent) within the IEEE 754
safe range (|n| ≤ 2^53 − 1).

### 2.1 Canonical JSON (signer side)

The signer MUST serialize the claims as canonical JSON:

1. Members sorted by key, comparing keys by Unicode code point. All v1 keys are
   ASCII, so this is plain byte order.
2. No whitespace anywhere outside strings.
3. Strings encoded as UTF-8, with non-ASCII characters written directly (not as
   `\uXXXX` escapes). Escape only `"`, `\` and the control characters
   U+0000 to U+001F, as JSON requires.
4. No byte order mark, no trailing newline.

In Python this is exactly:

```python
json.dumps(claims, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
```

In JavaScript, `JSON.stringify` of an object built with keys inserted in sorted
order produces the same bytes for any v1 card that contains no lone surrogates.

### 2.2 Verifier rule: never re-serialize

A verifier MUST verify the signature over the decoded `claims_json_bytes`
exactly as received, and MUST NOT re-serialize the parsed object before
verifying. Canonical form makes signing reproducible; it is not part of
verification.

## 3. Signature

* Algorithm: ECDSA on curve P-256 (secp256r1, prime256v1) with SHA-256.
* Message: `claims_json_bytes` (the raw JSON bytes, not their base64url form).
* Encoding: IEEE P1363, that is `r || s`, each a 32-byte big-endian unsigned
  integer, 64 bytes in total. Not DER.
* Both low-S and high-S values MUST be accepted. WebCrypto and Python
  `cryptography` emit either.
* ECDSA is randomized: signing the same claims twice gives different
  signatures. Test vectors therefore check verification, not signing output.

Python (`cryptography`) signer sketch:

```python
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.asymmetric.utils import decode_dss_signature

der = private_key.sign(claims_json_bytes, ec.ECDSA(hashes.SHA256()))
r, s = decode_dss_signature(der)
signature = r.to_bytes(32, "big") + s.to_bytes(32, "big")
```

## 4. Public keys

A public key is the uncompressed SEC1 point `0x04 || X || Y` (65 bytes),
base64url-encoded without padding. In Python:

```python
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
raw = public_key.public_bytes(Encoding.X962, PublicFormat.UncompressedPoint)
```

The verifier selects the key whose `kid` equals the card's `kid`. An unknown
`kid` means "not authentic". The app's trusted keys live in
`SARTHI_PUBLIC_KEYS` (`src/lib/sarthi-keys.ts`); each entry has `kid`,
`publicKey` and `dev`. To trust the production key, append its entry with
`dev: false`. No other code changes are needed.

## 5. Compact form

```
compact = B64U(claims_json_bytes) "." B64U(signature)
```

* `B64U` is base64url (RFC 4648 §5) **without** `=` padding. Decoders MUST
  reject padding, characters outside `[A-Za-z0-9_-]`, and non-canonical
  encodings (non-zero unused bits in the last character).
* Exactly one `.` separator.
* The decoded signature MUST be exactly 64 bytes.
* The whole compact string MUST be at most **1024 bytes**. Leading and trailing
  whitespace is ignored by the verifier; the signer MUST NOT emit any.

### 5.1 Links and QR codes

A QR code SHOULD carry the deep link, so a phone's stock camera opens the app:

```
sarthi112://card?p=<compact>
```

The app also accepts `sarthi112://card/<compact>` and the bare compact string
(paste, or a QR code that holds only the payload). The compact alphabet needs no
URL escaping; percent-encoded payloads are accepted too.

## 6. Verification result

The verifier returns exactly one of:

1. **Not authentic** if any of these holds: the compact form is malformed; the
   claims break section 2; the `kid` is unknown; the signature does not verify.
2. **Expired** if the signature verifies and `now >= valid_until` (both in
   seconds; `now` is the device clock).
3. **Authentic** otherwise.

A forged card is never reported as "expired": the signature check comes first.
There is no offline revocation; the app says so on every authentic card.

## 7. Mesh relay rule

On the SARTHI-112 Mesh BLE network a card travels in an envelope of type
`SarthiCard` (`4`) whose payload is the compact string as ASCII bytes. See
`src/lib/protocol.ts` for the 34-byte envelope header.

* A relay MUST verify every card it receives and MUST drop, without storing or
  forwarding, any card that is not authentic **or** whose `valid_until` has
  passed.
* The envelope header is not authenticated. A relay MUST NOT trust its
  `createdAt` or `ttlSeconds`. It re-stamps the envelope so that
  `createdAt + ttlSeconds = valid_until` (with `createdAt` floored to the
  minute), capped at 7 days.
* Each device additionally caps how long it carries anything at 6 hours from
  first sight (`MAX_LOCAL_RETENTION_MS`), so a card can leave a phone earlier
  than `valid_until`, never later.
* Duplicates are suppressed by envelope id and by `SHA-256(claims_json_bytes)`,
  so the same card re-wrapped or re-signed is carried once.
* A device MUST NOT originate a broadcast for a card that is not authentic at
  that moment.

## 8. Web Bluetooth bridge

A web page (for example the SARTHI-112 web app in Chrome on a laptop or phone)
can hand a signed card to a nearby phone running the SARTHI-112 Android app
over Bluetooth, with no internet on either side. The phone verifies the card
exactly like a pasted one (section 6) and, if it is authentic, broadcasts it
into the mesh (section 7). Anything else is dropped silently. The bridge adds
no trust: it is just another way to deliver the compact string.

**Availability.** Android only, and only while the app's mesh radio is on (the
GATT server runs with the mesh). The phone advertises the service UUID, so a
browser can filter on it.

| Item | UUID |
|------|------|
| Service (the existing mesh service, advertised) | `7b3c1a80-9f42-4e17-9a6d-2c5e8b1f0d31` |
| Card bridge characteristic, WRITE with response | `7b3c1a83-9f42-4e17-9a6d-2c5e8b1f0d31` |

The other characteristics in the service (`7b3c1a81-…`, `7b3c1a82-…`) are the
phone-to-phone mesh link. A bridge client MUST NOT touch them.

**Framing.** Each write is one chunk:

```
chunk = flags (1 byte) || ascii_bytes (0 or more)
flags: 0x01 START  (discard any partial card from this client, begin a new one)
       0x02 END    (the card is complete; verify and broadcast it)
```

A card that fits in one write uses flags `0x03`. Rules the phone enforces:

* Write with response only. Long (prepared) writes are rejected with
  `GATT_REQUEST_NOT_SUPPORTED` (0x06).
* Each chunk MUST fit in one ATT write: at most `MTU - 3` bytes including the
  flags byte. 20 bytes always fits (default MTU 23), so 19 card bytes per chunk
  is the safe choice.
* Bytes after the flags MUST be in `[A-Za-z0-9_.-]`. Anything else, a chunk
  without a preceding START, or a total over 1024 card bytes discards the
  partial card and answers `GATT_FAILURE` (0x101) or
  `GATT_INVALID_ATTRIBUTE_LENGTH` (0x0D).
* A successful write answers `GATT_SUCCESS`. Success means "received", not
  "authentic": verification happens after END, in the app.

Web Bluetooth sketch (Chrome):

```js
const SERVICE = '7b3c1a80-9f42-4e17-9a6d-2c5e8b1f0d31';
const BRIDGE = '7b3c1a83-9f42-4e17-9a6d-2c5e8b1f0d31';

async function sendCard(compact) {
  const device = await navigator.bluetooth.requestDevice({ filters: [{ services: [SERVICE] }] });
  const server = await device.gatt.connect();
  const ch = await (await server.getPrimaryService(SERVICE)).getCharacteristic(BRIDGE);
  const bytes = new TextEncoder().encode(compact);
  const CHUNK = 19;
  for (let i = 0; i < bytes.length || i === 0; i += CHUNK) {
    const part = bytes.slice(i, i + CHUNK);
    const flags = (i === 0 ? 0x01 : 0) | (i + CHUNK >= bytes.length ? 0x02 : 0);
    const frame = new Uint8Array(1 + part.length);
    frame[0] = flags;
    frame.set(part, 1);
    await ch.writeValueWithResponse(frame);
  }
  server.disconnect();
}
```

## 9. Test vectors

Generated with `scripts/sign-sarthi-card.mjs` and the DEV key below. Both are
authentic at `now = 1796864400` (2026-12-10T01:00:00Z). Vector 1 is expired at
and after `1796882400`; vector 2 at and after `1796947200`.

**DEV public key** (`kid` = `dev-2026-12`, `dev: true`):

```
BI0CE48G3sc5Sqc5pTycfVtObBqFye-t0t_Lrz2IUJqPTU9ItbE_IofU9nOf2KHVwwk-JiOBmJi_5cPPTU49eY4
```

### Vector 1: ASCII, no `url`

claims_json_bytes (UTF-8):

```
{"action":"Move to higher ground now","id":"TV-0001","issued_at":1796860800,"kid":"dev-2026-12","scope":"Jalandhar, Punjab: wards 3-7","status":"Flood alert: VERIFIED with official source","v":1,"valid_until":1796882400}
```

compact:

```
eyJhY3Rpb24iOiJNb3ZlIHRvIGhpZ2hlciBncm91bmQgbm93IiwiaWQiOiJUVi0wMDAxIiwiaXNzdWVkX2F0IjoxNzk2ODYwODAwLCJraWQiOiJkZXYtMjAyNi0xMiIsInNjb3BlIjoiSmFsYW5kaGFyLCBQdW5qYWI6IHdhcmRzIDMtNyIsInN0YXR1cyI6IkZsb29kIGFsZXJ0OiBWRVJJRklFRCB3aXRoIG9mZmljaWFsIHNvdXJjZSIsInYiOjEsInZhbGlkX3VudGlsIjoxNzk2ODgyNDAwfQ.x1d08aesTeqVzO5KheH75EuLOs0BjlbJ7NHlO6Ul5ZUXMoomKq7fYFgCplxnPi2cdkCW867wC3_Ephe_21NhWg
```

signature (base64url, r||s):

```
x1d08aesTeqVzO5KheH75EuLOs0BjlbJ7NHlO6Ul5ZUXMoomKq7fYFgCplxnPi2cdkCW867wC3_Ephe_21NhWg
```

### Vector 2: non-ASCII (Hindi), with `url`

claims_json_bytes (UTF-8):

```
{"action":"ऊँची जगह पर जाएँ","id":"TV-0002","issued_at":1796860800,"kid":"dev-2026-12","scope":"जालंधर, पंजाब","status":"बाढ़ चेतावनी: सत्यापित","url":"https://example.org/c/TV-0002","v":1,"valid_until":1796947200}
```

compact:

```
eyJhY3Rpb24iOiLgpIrgpIHgpJrgpYAg4KSc4KSX4KS5IOCkquCksCDgpJzgpL7gpI_gpIEiLCJpZCI6IlRWLTAwMDIiLCJpc3N1ZWRfYXQiOjE3OTY4NjA4MDAsImtpZCI6ImRldi0yMDI2LTEyIiwic2NvcGUiOiLgpJzgpL7gpLLgpILgpKfgpLAsIOCkquCkguCknOCkvuCkrCIsInN0YXR1cyI6IuCkrOCkvuCkouCkvCDgpJrgpYfgpKTgpL7gpLXgpKjgpYA6IOCkuOCkpOCljeCkr-CkvuCkquCkv-CkpCIsInVybCI6Imh0dHBzOi8vZXhhbXBsZS5vcmcvYy9UVi0wMDAyIiwidiI6MSwidmFsaWRfdW50aWwiOjE3OTY5NDcyMDB9.BqxQkJ_IDdLQ70sKGBUrDoQ4Ag_1WySQdZf7lqErC9-i8oMkqfxuoMvI5AjnQGfJW4bHNkmMHKiipY_0surX4Q
```

signature (base64url, r||s):

```
BqxQkJ_IDdLQ70sKGBUrDoQ4Ag_1WySQdZf7lqErC9-i8oMkqfxuoMvI5AjnQGfJW4bHNkmMHKiipY_0surX4Q
```

A Python implementation passes if, for both vectors: the canonical
serialization of the parsed claims equals `claims_json_bytes` byte for byte;
the signature verifies under the DEV public key; and changing any byte of the
claims makes verification fail. `src/lib/__tests__/sarthi.test.ts` runs the
same checks for the app.

## 10. The DEV key

The DEV private key is not in this repository. Anyone who holds it can mint
cards the app calls authentic, which is why the app shows a **DEV KEY** badge
on every card it signs. Remove the DEV entry from `SARTHI_PUBLIC_KEYS` before
any real deployment.
