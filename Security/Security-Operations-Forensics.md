# Security Operations & Forensics Cheatsheet

**Read-only host, identity, certificate, and network checks for security incident responders.**

---

## **1. Linux Audit & Login Evidence**

```bash
last -Fai
lastb -Fai
lastlog
sudo ausearch -m USER_LOGIN,USER_AUTH -ts recent
sudo aureport --auth --summary
journalctl -u ssh --since today
```

---

## **2. File Integrity & Capabilities**

```bash
find /etc /usr/local/bin -xdev -type f -perm /6000 -ls 2>/dev/null
getcap -r / 2>/dev/null
stat <suspicious-file>
sha256sum <suspicious-file>
rpm -Va                         # RPM package verification
debsums -s                      # Debian package verification
```

---

## **3. TLS & Certificate Investigation**

```bash
openssl s_client -connect host:443 -servername host -verify_return_error </dev/null
openssl x509 -in cert.pem -noout -fingerprint -sha256 -dates -issuer -subject
step certificate inspect cert.pem
```

---

## **4. Network Evidence**

```bash
ss -plant
ip neigh show
ip -s link
sudo tcpdump -ni any -s 128 -w incident.pcap 'host <ip>'
```

**Evidence handling:** record UTC timestamps and host identity, hash collected files, restrict access to packet captures, and preserve originals. Do not execute unknown binaries or modify suspected evidence during collection.