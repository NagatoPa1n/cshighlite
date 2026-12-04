FROM golang:1.25 AS build
WORKDIR /src
# Library versions are pinned in go.mod / go.sum; run `go mod tidy` locally to update them.
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 go build -o /parser .

FROM gcr.io/distroless/static-debian12
COPY --from=build /parser /parser
ENTRYPOINT ["/parser"]
