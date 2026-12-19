FROM alpine:3.20

# bash for the script, iproute2 for "ss", tzdata for TZ;
# awk, grep, find, sha256sum come with alpine (busybox)
RUN apk add --no-cache bash iproute2 tzdata && adduser -D -u 1000 guard

WORKDIR /app
COPY guard.sh .
RUN chmod +x guard.sh

# never run as root
USER guard

# docker-compose.yml mounts:  the project read-only at /watch  (files to fingerprint)
#                             the host's /var/log read-only at /host/log  (auth log)
ENV OUT_DIR=/data \
    WATCH=/watch \
    AUTH_LOGS="/host/log/auth.log /host/log/secure"

CMD ["./guard.sh"]
