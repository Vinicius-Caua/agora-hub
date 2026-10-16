FROM python:3.12-slim

RUN pip install --no-cache-dir piper-tts==1.8.0 \
 && useradd --create-home voz \
 && mkdir -p /data && chown voz:voz /data

COPY server.py /app/server.py
# garante leitura pelo usuário voz mesmo se o arquivo do host vier com modo 600
RUN chmod -R a+rX /app
USER voz
EXPOSE 5000
CMD ["python", "/app/server.py"]
