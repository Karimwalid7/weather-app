FROM node:17-alpine
WORKDIR /usr/src/app
COPY package*.json ./
RUN npm install
COPY . .
EXPOSE 3030
ENTRYPOINT ["node"]
CMD [ "app.js" ]