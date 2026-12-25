# Host Security Incident Commands

**Read-only host, identity, certificate, and network checks for incident responders.**

---

## **1. Login & Audit Evidence**

```bash
last -Fai
lastb -Fai
lastlog
sudo ausearch -m USER_LOGIN,USER_AUTH -ts recent
sudo aureport --auth --summary
journalctl -u ssh --since today
```

## **2. File Integrity & Capabilities**

```bash
find /etc /usr/local/bin -xdev -type f -perm /6000 -ls 2>/dev/null
getcap -r /usr/local/bin 2>/dev/null
stat <suspicious-file>
sha256sum <suspicious-file>
rpm -Va
debsums -s
```

## **3. TLS & Network Evidence**

```bash
openssl s_client -connect host:443 -servername host -verify_return_error </dev/null
openssl x509 -in cert.pem -noout -fingerprint -sha256 -dates -issuer -subject
ss -plant
ip neigh show
ip -s link
sudo tcpdump -ni any -s 128 -w incident.pcap 'host <ip>'
```

**Evidence handling:** record UTC timestamps and host identity, hash collected files, restrict packet-capture access, and preserve originals. Do not execute unknown binaries or modify suspected evidence during collection.