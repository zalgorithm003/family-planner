FROM python:3.12-alpine
RUN apk add --no-cache libseccomp
WORKDIR /worker
COPY apps/plugin-worker/main.py ./main.py
USER 65532:65532
EXPOSE 8000
CMD ["python", "-I", "main.py"]