# 개발용. 배포용 이미지는 배포 단계에서 따로 만든다.
FROM node:22-slim
WORKDIR /code
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0"]
