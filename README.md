# IGNITRA

Wildfire prediction and management command centre. Everything runs offline once installed.

## Open it without installing anything
Open `website/index.html` in a browser. The simulation and AI model run in the page.

## Run it with the Python backend
```
cd backend
pip install -r requirements.txt
uvicorn main:app --port 8000
```
Open http://localhost:8000. The bottom of the sidebar then says "Predictions from the Python backend".

## Use the hackathon dataset
Put one CSV file in `backend/data/` and restart, or load it on the Simulation page.
It needs 4,096 lines (64 x 64) with: `row, col, temperature, moisture, vegetation`.
Optional columns: `slope, elevation, fire`. Moisture and vegetation can be 0-100 or 0-1.

## What is inside
| Part | File |
|---|---|
| Fire simulation (NumPy) | `backend/simulation.py` |
| AI training (scikit-learn) | `backend/train.py`, writes `backend/model.json` and `website/model.js` |
| API (FastAPI, Pandas) | `backend/main.py`: `/api/predict`, `/api/simulate`, `/api/dataset`, `/api/health` |
| Same simulation in the browser, sensors, crews | `website/engine.js` |
| Forest picture, flames and smoke (Canvas) | `website/forest.js` |
| Pages (React, Recharts) and map (Leaflet) | `website/pages.js`, `website/map.js`, `website/main.js` |

React is written with `htm`, so there is no build step. After adding new Tailwind classes, run the command in `tailwind.config.js`.

## India map
`website/india.js` holds the district outlines, simplified from https://github.com/udit-001/india-maps-data. Any district can be opened;
example dry-season weather for each state is in `CLIMATE` in `website/store.js`. It is not live weather.

## What is simulated
The India map is real. The forest inside each place, weather, fire, sensors and crews are made up for the demonstration. The AI model was trained only on
simulated fires, so its accuracy describes simulated fires, not real ones. Do not use it to make decisions in a real fire.
