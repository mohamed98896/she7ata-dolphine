# nginx that runs as a normal user (not root) and listens on port 8080
FROM nginxinc/nginx-unprivileged:1.27-alpine

COPY index.html report.html style.css common.js app.js report.js /usr/share/nginx/html/

# the data files (history.csv, alerts.log, prediction.json) are mounted
# read-only at /usr/share/nginx/html/data by docker-compose.yml
EXPOSE 8080
