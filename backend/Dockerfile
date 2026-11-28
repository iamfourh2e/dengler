FROM golang:1.26-alpine AS builder
WORKDIR /app
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -o /dengler-server ./cmd/server && \
    CGO_ENABLED=0 GOOS=linux go build -o /dengler-seed ./cmd/seed

FROM alpine:3.21
RUN apk add --no-cache ca-certificates tzdata
WORKDIR /app
COPY --from=builder /dengler-server /usr/local/bin/dengler-server
COPY --from=builder /dengler-seed /usr/local/bin/dengler-seed
EXPOSE 8080 50051
CMD ["dengler-server"]
