# Reverse Proxy & TLS Forensics Cheatsheet

**Nginx, TLS handshake, socket, and upstream diagnostics for production incidents.**

---

## **1. Nginx Runtime**

```bash
nginx -T
nginx -t
nginx -V
nginx -s reload
curl -sS -o /dev/null -w '%{http_code} %{time_connect} %{time_starttransfer}\n' https://example.com/
```

## **2. TLS Chain & SNI**

```bash
openssl s_client -connect example.com:443 -servername example.com -showcerts </dev/null
openssl x509 -in fullchain.pem -noout -subject -issuer -dates -ext subjectAltName
openssl verify -CAfile chain.pem certificate.pem
curl -Iv --resolve example.com:443:<ip> https://example.com/
```

## **3. Socket & Upstream**

```bash
ss -ltnp
ss -tan state syn-recv
curl --connect-timeout 2 --max-time 10 -sS -D- http://127.0.0.1:8080/health
nc -vz <upstream-host> <port>
getent hosts <upstream-host>
journalctl -u nginx --since '15 min ago' -o short-iso
```

**Before reload:** validate config, certificate chain, and upstream reachability; retain the prior known-good configuration for rollback.