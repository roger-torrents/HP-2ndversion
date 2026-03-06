import {GoogleGenAI, Type} from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });

export interface AnalysisResult {
  isBlurry: boolean;
  blurReason?: string;
  errors: {
    type: string;
    description: string;
    repairCost: number;
    coordinates: {
      x: number;
      y: number;
      width: number;
      height: number;
    };
  }[];
  overallHealth: "Excellent" | "Good" | "Fair" | "Poor";
  summary: string;
  totalRepairCost: number;
  estimatedResaleValue: number;
  originalPrice: number;
  estimatedRemainingLifeYears: number;
  recommendation: {
    action: "Repair" | "Sell As-Is" | "Recycle";
    reasoning: string;
  };
}

export interface SitePrintAnalysisResult {
  isBlurry: boolean;
  blurReason?: string;
  componentType: "Gears" | "Inkjet" | "Unknown";
  condition: "Excellent" | "Good" | "Fair" | "Worn" | "Critical";
  wearLevel: number; // 0-100 (For inkjet, this is clog/wear level)
  estimatedRemainingLifeYears: number;
  repairNeeded: boolean;
  repairTimeline?: string;
  devaluationPercentage: number;
  summary: string;
  detectedIssues: {
    type: string;
    description: string;
    severity: "Low" | "Medium" | "High";
  }[];
}

export async function analyzeLaptopImage(base64Image: string, model: string): Promise<AnalysisResult> {
  const modelName = "gemini-3-flash-preview";
  
  const prompt = `
    You are an expert HP hardware diagnostic and refurbishment AI. 
    Analyze the provided image of an HP laptop (Model: ${model}).
    Focus on external issues: outer shell damage, screen cracks/pixels, and keyboard defects (missing keys, worn labels).
    
    1. Check if the image is blurry or too dark to analyze.
    2. If clear, detect all visible external errors.
    3. For each error, provide its bounding box coordinates in normalized format (0-1000).
    4. For each error, estimate a realistic repair cost in USD based on standard refurbishment prices.
    5. Provide an overall health assessment.
    6. Calculate the total repair cost by summing all individual error costs.
    7. Provide an approximation of the price that the laptop could be resold for in a refurbishment market after these repairs are completed, considering the specific model: ${model}.
    8. Estimate the original retail price of this laptop model (${model}) when it was new.
    9. Estimate the remaining useful life in years. Take into account that the total useful life for a new HP product is 10 years.
    10. Provide a recommendation: Should the user "Repair" it, "Sell As-Is", or "Recycle" it? Base this on the repair cost vs. resale value vs. original price. Provide a brief reasoning.
    
    Return the result strictly in JSON format.
  `;

  const response = await ai.models.generateContent({
    model: modelName,
    contents: [
      {
        parts: [
          { text: prompt },
          {
            inlineData: {
              mimeType: "image/jpeg",
              data: base64Image.split(",")[1] || base64Image,
            },
          },
        ],
      },
    ],
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          isBlurry: { type: Type.BOOLEAN },
          blurReason: { type: Type.STRING },
          errors: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                type: { type: Type.STRING },
                description: { type: Type.STRING },
                repairCost: { type: Type.NUMBER, description: "Estimated repair cost in USD" },
                coordinates: {
                  type: Type.OBJECT,
                  properties: {
                    x: { type: Type.NUMBER, description: "Left coordinate (0-1000)" },
                    y: { type: Type.NUMBER, description: "Top coordinate (0-1000)" },
                    width: { type: Type.NUMBER, description: "Width (0-1000)" },
                    height: { type: Type.NUMBER, description: "Height (0-1000)" },
                  },
                  required: ["x", "y", "width", "height"],
                },
              },
              required: ["type", "description", "repairCost", "coordinates"],
            },
          },
          overallHealth: { type: Type.STRING, enum: ["Excellent", "Good", "Fair", "Poor"] },
          summary: { type: Type.STRING },
          totalRepairCost: { type: Type.NUMBER, description: "Sum of all repair costs in USD" },
          estimatedResaleValue: { type: Type.NUMBER, description: "Estimated resale value after refurbishment in USD" },
          originalPrice: { type: Type.NUMBER, description: "Estimated original retail price in USD" },
          estimatedRemainingLifeYears: { type: Type.NUMBER, description: "Estimated remaining useful life in years" },
          recommendation: {
            type: Type.OBJECT,
            properties: {
              action: { type: Type.STRING, enum: ["Repair", "Sell As-Is", "Recycle"] },
              reasoning: { type: Type.STRING },
            },
            required: ["action", "reasoning"],
          },
        },
        required: ["isBlurry", "errors", "overallHealth", "summary", "totalRepairCost", "estimatedResaleValue", "originalPrice", "estimatedRemainingLifeYears", "recommendation"],
      },
    },
  });

  return JSON.parse(response.text || "{}");
}

export async function analyzeSitePrintComponent(base64Image: string): Promise<SitePrintAnalysisResult> {
  const modelName = "gemini-3-flash-preview";
  
  const prompt = `
    You are an expert HP SitePrint maintenance AI. 
    Analyze the provided image of an HP SitePrint robot component.
    The component could be the GEARS or the INKJET DEVICE (printhead/nozzles).
    
    1. Identify the component type: "Gears", "Inkjet", or "Unknown".
    2. Check if the image is blurry or too dark.
    3. Assess the condition (Excellent, Good, Fair, Worn, Critical).
    4. Estimate the wear/clog level as a percentage (0-100). For inkjet, this represents nozzle clogging, ink buildup, or mechanical wear.
    5. Estimate the remaining useful life in years before a major repair or replacement is needed. Take into account that the total useful life for a new HP product is 10 years.
    6. Determine if a repair/maintenance is needed now and provide a timeline (e.g., "Immediate", "Within 6 months").
    7. Estimate the devaluation percentage of the component system due to its current state.
    8. List specific detected issues (e.g., gear teeth wear, nozzle clogs, ink leaks, debris, lubrication failure) with severity.
    
    Return the result strictly in JSON format.
  `;

  const response = await ai.models.generateContent({
    model: modelName,
    contents: [
      {
        parts: [
          { text: prompt },
          {
            inlineData: {
              mimeType: "image/jpeg",
              data: base64Image.split(",")[1] || base64Image,
            },
          },
        ],
      },
    ],
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          isBlurry: { type: Type.BOOLEAN },
          blurReason: { type: Type.STRING },
          componentType: { type: Type.STRING, enum: ["Gears", "Inkjet", "Unknown"] },
          condition: { type: Type.STRING, enum: ["Excellent", "Good", "Fair", "Worn", "Critical"] },
          wearLevel: { type: Type.NUMBER, description: "Wear or clog percentage 0-100" },
          estimatedRemainingLifeYears: { type: Type.NUMBER },
          repairNeeded: { type: Type.BOOLEAN },
          repairTimeline: { type: Type.STRING },
          devaluationPercentage: { type: Type.NUMBER },
          summary: { type: Type.STRING },
          detectedIssues: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                type: { type: Type.STRING },
                description: { type: Type.STRING },
                severity: { type: Type.STRING, enum: ["Low", "Medium", "High"] },
              },
              required: ["type", "description", "severity"],
            },
          },
        },
        required: ["isBlurry", "componentType", "condition", "wearLevel", "estimatedRemainingLifeYears", "repairNeeded", "devaluationPercentage", "summary", "detectedIssues"],
      },
    },
  });

  return JSON.parse(response.text || "{}");
}
