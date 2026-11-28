FROM python:3.11-slim

WORKDIR /app
COPY . .

ENV PORT=8765
ENV ZEROINK_DATA_DIR=/app/data

EXPOSE 8765
CMD ["python3", "server.py"]
