FROM node:22-alpine AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
RUN npm ci
COPY web/ ./
RUN npm run build

FROM golang:1.26-alpine AS server
WORKDIR /src
COPY server/go.mod server/go.sum ./
RUN go mod download
COPY server/ ./
RUN go test ./internal/domain/ && CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /kpfc ./cmd/server

FROM alpine:3.22
COPY --from=server /kpfc /kpfc
COPY --from=web /web/dist /web
ENV WEB_DIR=/web
USER nobody
EXPOSE 8080
ENTRYPOINT ["/kpfc"]
