# OpenSSL, TLS & PKI Cheatsheet

**OpenSSL** is the Swiss Army knife for X.509 certificates, CSRs, private keys, mTLS chains, format conversion, and live TLS handshake debugging. Almost every production `502`/`ERR_CERT_*`/`x509:` failure becomes obvious in seconds once you know the right `openssl` command.

---

## **1. File Extensions & Formats Cheat Table**

| Extension | Format | Typical Contents |
| --- | --- | --- |
| `.pem` | Base64 ASCII (`-----BEGIN ...-----`) | Cert, key, CSR, or full chain bundle |
| `.crt` / `.cer` | Usually PEM (occasionally DER) | Public X.509 certificate |
| `.key` | PEM (chmod `600`!) | Private key (`RSA` or `EC` / `ED25519`) |
| `.csr` | PEM | Certificate Signing Request sent to a CA |
| `.der` | Binary ASN.1 | Single cert/key (Java/Windows tools) |
| `.p12` / `.pfx` | Binary PKCS#12 (password-protected) | Bundled private key + cert + CA chain |
| `.jks` | Java KeyStore | JVM services (prefer PKCS#12 on Java 11+) |

---

## **2. Inspect Certificates, CSRs & Private Keys**

```bash
# Full human-readable X.509 cert dump (issuer, dates, SANs, key usage)
openssl x509 -in cert.pem -text -noout

# Fast expiry check — fails with exit 1 if expiring within 30 days (2592000s)!
openssl x509 -in cert.pem -checkend 2592000 -noout \
  && echo "OK (>30d left)" || echo "RENEW SOON"

# Only dates, subject, issuer & Subject Alternative Names (SANs)
openssl x509 -in cert.pem -noout -dates -subject -issuer -ext subjectAltName

# Inspect a CSR before sending to a CA (confirm SANs are present!)
openssl req -in app.csr -text -noout -verify

# Check private key validity (RSA vs EC)
openssl pkey -in app.key -check -noout

# Confirm a certificate matches its private key (hashes MUST be identical!)
openssl x509 -noout -pubkey -in cert.pem | openssl sha256
openssl pkey -pubout -in app.key | openssl sha256

# Verify a certificate chain against a CA bundle
openssl verify -CAfile ca.pem -untrusted intermediate.pem cert.pem
```

---

## **3. Generate Keys, CSRs & Self-Signed SAN Certs**

Modern browsers, Go (`crypto/tls`), and Kubernetes **reject certificates without `subjectAltName` (SAN)** — Common Name (`CN`) alone is ignored.

```bash
# Generate modern ECDSA P-256 private key (faster & smaller than RSA-4096)
openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out app.key
chmod 600 app.key

# Generate RSA-4096 private key (for legacy clients)
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:4096 -out rsa.key

# Create a CSR with SANs in one command (OpenSSL 1.1.1+ / 3.x)
openssl req -new -key app.key -out app.csr \
  -subj "/CN=api.internal/O=Platform" \
  -addext "subjectAltName=DNS:api.internal,DNS:*.api.internal,IP:10.0.1.10"

# Self-signed local dev cert with SANs (valid 365 days, zero config file!)
openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes \
  -keyout dev.key -out dev.crt -days 365 \
  -subj "/CN=localhost" \
  -addext "subjectAltName=DNS:localhost,IP:127.0.0.1" \
  -addext "basicConstraints=critical,CA:FALSE" \
  -addext "keyUsage=critical,digitalSignature,keyEncipherment" \
  -addext "extendedKeyUsage=serverAuth"
```

---

## **4. Local Root CA & mTLS Client/Server Certificates**

Minimal working PKI for testing mutual TLS (`mTLS`) locally, on staging clusters, or with Envoy/Nginx/Kafka.

```bash
# 1. Create a local Root CA (keep ca.key strictly offline/secret!)
openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out ca.key
openssl req -x509 -new -nodes -key ca.key -sha256 -days 3650 \
  -subj "/CN=Local-Dev-Root-CA" -out ca.crt \
  -addext "basicConstraints=critical,CA:TRUE" \
  -addext "keyUsage=critical,keyCertSign,cRLSign"

# 2. Create server extfile (serverAuth + SANs)
cat > server.ext <<'EOF'
basicConstraints=critical,CA:FALSE
keyUsage=critical,digitalSignature,keyEncipherment
extendedKeyUsage=serverAuth
subjectAltName=DNS:svc.local,DNS:localhost,IP:127.0.0.1
EOF

# 3. Sign server CSR with our Root CA
openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out server.key
openssl req -new -key server.key -subj "/CN=svc.local" -out server.csr
openssl x509 -req -in server.csr -CA ca.crt -CAkey ca.key -CAcreateserial \
  -out server.crt -days 365 -sha256 -extfile server.ext

# 4. Create client cert for mTLS (extendedKeyUsage=clientAuth)
cat > client.ext <<'EOF'
basicConstraints=critical,CA:FALSE
keyUsage=critical,digitalSignature
extendedKeyUsage=clientAuth
EOF
openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out client.key
openssl req -new -key client.key -subj "/CN=worker-1" -out client.csr
openssl x509 -req -in client.csr -CA ca.crt -CAkey ca.key -CAcreateserial \
  -out client.crt -days 90 -sha256 -extfile client.ext

# 5. Test mTLS endpoint with curl
curl --cacert ca.crt --cert client.crt --key client.key https://svc.local/
```

---

## **5. Format Conversion (PEM ↔ DER ↔ PKCS#12)**

```bash
# PEM → PKCS#12 bundle (.p12 / .pfx) with full chain
openssl pkcs12 -export -out app.p12 -inkey app.key -in app.crt \
  -certfile intermediate.crt

# Extract private key & cert back out of PKCS#12 (strip passphrase if needed)
openssl pkcs12 -in app.p12 -nocerts -nodes -out app.key
openssl pkcs12 -in app.p12 -clcerts -nokeys -out app.crt
openssl pkcs12 -in app.p12 -cacerts -nokeys -out chain.crt

# PEM ↔ DER
openssl x509 -in cert.pem -outform DER -out cert.der
openssl x509 -in cert.der -inform DER -outform PEM -out cert.pem

# Build fullchain.pem in correct order: LEAF FIRST, then intermediates!
cat app.crt intermediate.crt > fullchain.pem
```

> [!WARNING]
> Always concatenate `fullchain.pem` with the **leaf certificate first**, followed by each intermediate up to (but usually excluding) the Root CA. Reversing the order breaks TLS verification in Nginx, Envoy, and Go.

---

## **6. Live TLS Handshake & Endpoint Debugging (`s_client`)**

```bash
# Inspect live server cert, chain, protocol, cipher & Verify return code
openssl s_client -connect example.com:443 -servername example.com \
  </dev/null 2>/dev/null | openssl x509 -noout -dates -subject -issuer

# Check full cert chain + verify status (look for "Verify return code: 0 (ok)")
openssl s_client -connect example.com:443 -servername example.com \
  -showcerts </dev/null | grep -E "s:|i:|Verify return code"

# Test STARTTLS services (SMTP / PostgreSQL / LDAP)
openssl s_client -connect smtp.example.com:587 -starttls smtp </dev/null
openssl s_client -connect db.internal:5432 -starttls postgres </dev/null

# Force TLS 1.3 or verify legacy TLS 1.1 is disabled!
openssl s_client -connect example.com:443 -servername example.com -tls1_3 </dev/null
openssl s_client -connect example.com:443 -servername example.com -tls1_1 </dev/null

# Test mTLS handshake directly against an API / Envoy / Kafka broker
openssl s_client -connect api.internal:443 -servername api.internal \
  -CAfile ca.crt -cert client.crt -key client.key </dev/null

# Check OCSP stapling status on a production domain
openssl s_client -connect example.com:443 -servername example.com \
  -status </dev/null 2>/dev/null | grep -A 5 "OCSP Response"
```

---

## **7. Common TLS Errors & Fast Fixes**

| Error | Meaning | Fix |
| --- | --- | --- |
| `unable to verify the first certificate` | Server omitted intermediate CA | Serve `fullchain.pem` (leaf + intermediates) |
| `certificate relies on legacy Common Name` | Missing `subjectAltName` | Re-issue CSR/cert with `DNS:` / `IP:` SANs |
| `key values mismatch` | Cert and `.key` don't pair | Compare `openssl ... -pubkey \| sha256` hashes |
| `Verify return code: 21` | Untrusted / self-signed issuer | Pass `-CAfile` or install Root CA in OS trust store |
| `bad decrypt` / prompts for password | Encrypted private key | Decrypt with `openssl pkey -in enc.key -out plain.key` |
| `wrong version number` | Connecting TLS to a plaintext port | Check port / Ingress / `--starttls` flag |

---

## **8. Hidden, Rare & Power-User Tricks**

```bash
# Generate cryptographically strong secrets, tokens & base64 keys
openssl rand -hex 32                          # 256-bit hex secret
openssl rand -base64 32                       # 256-bit base64 key

# Print SHA-256 certificate fingerprint (pinning / Kubernetes webhooks)
openssl x509 -in cert.pem -noout -fingerprint -sha256

# Split a multi-cert PEM bundle into individual numbered files
awk 'BEGIN {c=0} /BEGIN CERT/{c++} {print > ("cert-" c ".pem")}' fullchain.pem

# One-line alertable expiry check for a remote host (prints exact enddate)
echo | openssl s_client -servername example.com -connect example.com:443 \
  2>/dev/null | openssl x509 -noout -enddate -ext subjectAltName

# Inspect raw ASN.1 structure of a weird DER/PEM file
openssl asn1parse -in cert.pem | head -40

# Create a quick HTTPS test server with zero extra tools!
openssl s_server -accept 8443 -cert dev.crt -key dev.key -www

# Encrypt/decrypt a file safely with AES-256-GCM / PBKDF2
openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -in sec.txt -out sec.enc
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -in sec.enc -out sec.txt
```

> [!NOTE]
> Always pass **`-servername <hostname>`** to `openssl s_client` — without SNI, ALBs, CloudFront, Cloudflare, and multi-tenant Ingress controllers return the wrong default certificate or abort the handshake.

---

## **Learning Resources**

* 🔗 [OpenSSL Official Documentation](https://docs.openssl.org/)
* 🛡️ [Mozilla SSL Configuration Generator](https://ssl-config.mozilla.org/)
* 🌐 [Nginx Cheatsheet](../Hosting/Nginx.md)
* 🔐 [SPIFFE/SPIRE & OpenBao](../Security/SPIFFE-SPIRE-and-OpenBao.md)
* 🧰 [External Secrets & cert-manager](../Platform-Engineering/External-Secrets-and-Cert-Manager.md)
