FROM python:3.14-slim-trixie
WORKDIR /app
COPY requirements.txt requirements.txt
RUN pip install --no-cache-dir --upgrade pip setuptools \
 && pip install --no-cache-dir -r requirements.txt
COPY . .
EXPOSE 4000
ENTRYPOINT ["python3"]
CMD [ "/app/main.py" ]