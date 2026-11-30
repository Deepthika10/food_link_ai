"""
FoodLink AI — FastAPI Recommendation Microservice
Provides REST endpoints for AI donation ranking and matching.
"""

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from typing import List, Dict, Any, Optional
import uvicorn
from matcher import calculate_matches

app = FastAPI(
    title="FoodLink AI Matching Engine",
    description="Microservice computing explainable 6-factor donation matches for NGOs",
    version="1.0.0"
)

class MatchRequest(BaseModel):
    ngo_info: Dict[str, Any]
    requirements: Dict[str, Any]
    donations: List[Dict[str, Any]]
    sort_by: Optional[str] = "match"

@app.get("/health")
def health_check():
    return {
        "status": "online",
        "service": "FoodLink AI Matching Engine",
        "algorithm": "6-Factor Transparent Weighted Model (Scikit-Learn/Pandas/NumPy compatible)",
        "weights": {
            "proximity": "25%",
            "food_category": "20%",
            "quantity": "20%",
            "urgency": "20%",
            "pickup_time": "10%",
            "dietary": "5%"
        }
    }

@app.post("/api/match")
def match_donations(req: MatchRequest):
    try:
        ranked = calculate_matches(req.ngo_info, req.requirements, req.donations)

        # Handle secondary sorting
        if req.sort_by == "distance":
            ranked.sort(key=lambda x: x.get("distance_km", 999))
        elif req.sort_by == "urgency":
            ranked.sort(key=lambda x: x.get("score_breakdown", {}).get("urgency", 0), reverse=True)
        elif req.sort_by == "quantity":
            ranked.sort(key=lambda x: x.get("quantity", 0), reverse=True)

        return {
            "success": True,
            "count": len(ranked),
            "recommendations": ranked
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=8000)

