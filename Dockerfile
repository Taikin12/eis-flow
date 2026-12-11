FROM nginx:alpine

COPY index.html style.css app.js /usr/share/nginx/html/
COPY vendor /usr/share/nginx/html/vendor
