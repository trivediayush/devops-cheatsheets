# Hosting & Web Server Deep Diagnostics

**Advanced Nginx, TLS, socket, and reverse-proxy checks for production incidents.**

---

## **1. Nginx Configuration & Runtime**

```bash
nginx -T                         # full effective config; redact secrets before sharing
nginx -t
nginx -V
nginx -s reload
curl -sS -o /dev/null -w '%{http_code} %{time_connect} %{time_starttransfer}\n' https://example.com/
```

---

## **2. TLS Certificate & Handshake**

```bash
openssl s_client -connect example.com:443 -servername example.com -showcerts </dev/null
openssl x509 -in fullchain.pem -noout -subject -issuer -dates -ext subjectAltName
openssl verify -CAfile chain.pem certificate.pem
curl -Iv --resolve example.com:443:<ip> https://example.com/
```

---

## **3. Socket & Upstream Checks**

```bash
ss -ltnp
ss -tan state syn-recv
curl --connect-timeout 2 --max-time 10 -sS -D- http://127.0.0.1:8080/health
nc -vz <upstream-host> <port>
getent hosts <upstream-host>
```

---

## **4. Log Pattern Extraction**

```bash
journalctl -u nginx --since '15 min ago' -o short-iso
awk '$9 ~ /^5/ {count[$9]++} END {for (c in count) print c,count[c]}' access.log
grep -E 'upstream timed out|connect\(\) failed|SSL_do_handshake' error.log
```

**Before reload:** validate config, confirm certificate chain and upstream reachability, and retain the prior known-good configuration for rollback.