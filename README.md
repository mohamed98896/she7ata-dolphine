# SysPet - Sh7ata the dolphin ~(^v^)>

A system-monitoring pet: the health of the computer becomes the mood of **Sh7ata**,
a dolphin that lives on a web page. Operating Systems - Project 12.

## Parts and owners

| Part              | Folder       | Owner        | Status      |
|-------------------|--------------|--------------|-------------|
| Senses            | `collector/` | Mohamed Taha | done        |
| Brain             | `brain/`     | Mohamed Taha | done        |
| Face and skeleton | `web/`       | Mohamed Taha | done        |
| Guard dog         | `guard/`     | Mohamed Taha | to do       |

Faces drawn by: Mohamed Taha (all seven).

## Run

```bash
docker compose up --build     # then open http://localhost:8080
```

The report of the last hour is at http://localhost:8080/report.html (link at the bottom of the page).

### Run one part alone

```bash
# senses: one line every 10 s into data/history.csv
docker build -t syspet-collector ./collector
docker run -d --pid host --read-only -v "$PWD/data:/data" syspet-collector

# brain: a prediction every 60 s into data/prediction.json
docker build -t syspet-brain ./brain
docker run -d --read-only -v "$PWD/data:/data" syspet-brain
```

Test the brain without real data: `bash brain/gen_synthetic.sh disk-filling && bash brain/brain.sh`

See [DESIGN.md](DESIGN.md) for the log format, thresholds and the creature.
