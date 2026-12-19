FROM alpine:3.20

# bash for the script; awk, df, grep, cut come with alpine (busybox)
RUN apk add --no-cache bash tzdata && adduser -D -u 1000 senses

WORKDIR /app
COPY collector.sh .
RUN chmod +x collector.sh

# never run as root
USER senses

# DISK_PATH=/data: inside Docker "/" is Docker's own virtual disk (always ~1%),
# but /data is mounted from the real computer, so df shows the real drive
ENV OUT_DIR=/data \
    DISK_PATH=/data

CMD ["./collector.sh"]
