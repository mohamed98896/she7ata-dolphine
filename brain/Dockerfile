FROM alpine:3.20

# bash for the script; awk already comes with alpine (busybox)
RUN apk add --no-cache bash tzdata && adduser -D -u 1000 brain

WORKDIR /app
COPY brain.sh .
RUN chmod +x brain.sh

# never run as root
USER brain

ENV HISTORY=/data/history.csv \
    OUT_DIR=/data

CMD ["./brain.sh", "--loop"]
