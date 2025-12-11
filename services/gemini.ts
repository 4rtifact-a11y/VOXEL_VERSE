/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/


import { GoogleGenAI, Modality } from "@google/genai";
import { extractHtmlFromText } from "../utils/html";

// Initialize Gemini Client
const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

export const IMAGE_SYSTEM_PROMPT = "Generate an isolated object/scene with defined edges and rich details on a simple background.";

export interface VoxelSettings {
  density: 'low' | 'medium' | 'high';
  complexity: 'simple' | 'balanced' | 'intricate';
  material: 'standard' | 'neon' | 'glass' | 'metallic';
  animation: 'static' | 'subtle' | 'active';
}

export const getVoxelPrompt = (settings: VoxelSettings): string => {
  const { density, complexity, material, animation } = settings;

  let densityInstruction = "";
  switch(density) {
      case 'low': densityInstruction = "Use a coarse grid (approx 16x16x16). Voxel size = 2.0. Focus on abstract, recognizable silhouettes."; break;
      case 'medium': densityInstruction = "Use a moderate grid (approx 32x32x32). Voxel size = 1.0. Balance structural accuracy with performance."; break;
      case 'high': densityInstruction = "CRITICAL: Use a HIGH DENSITY grid (approx 64x64x64 or higher). Voxel size = 0.5. You must capture fine details, textures, and small features. Do not simplify shapes; use thousands of voxels to approximate the image resolution as closely as possible."; break;
  }

  let complexityInstruction = "";
  switch(complexity) {
      case 'simple': complexityInstruction = "Focus on the main silhouette. Use clean, solid shapes with minimal noise or scattering."; break;
      case 'balanced': complexityInstruction = "Add moderate details, such as texture variations and small sub-structures."; break;
      case 'intricate': complexityInstruction = "Generate highly complex geometry with intricate layers, debris, scattered particles, and rich textural noise."; break;
  }

  let materialInstruction = "";
  switch(material) {
      case 'standard': materialInstruction = "Use THREE.MeshStandardMaterial with warm lighting and soft shadows. Matte finish."; break;
      case 'neon': materialInstruction = "Use bright, emissive colors. Dark background. Cyberpunk aesthetic. High contrast."; break;
      case 'glass': materialInstruction = "Use THREE.MeshPhysicalMaterial with transmission (glass effect), roughness 0.1, and thickness."; break;
      case 'metallic': materialInstruction = "Use THREE.MeshStandardMaterial with high metalness (0.8) and low roughness (0.2). Reflective industrial look."; break;
  }

  let animationInstruction = "";
  switch(animation) {
      case 'static': animationInstruction = "No animations other than standard camera rotation."; break;
      case 'subtle': animationInstruction = "Implement subtle environmental animations: gently floating objects (sine wave y-position), slowly rotating elements (windmills, floating crystals), or water surface undulation."; break;
      case 'active': animationInstruction = "Implement dynamic animations: particle systems (fire, smoke, magic sparkles) using simple InstancedMesh transformations, fast moving mechanical parts, or bouncing elements."; break;
  }

  return `
  I have provided an image. Write a complete, self-contained HTML file using Three.js to render this image as a 3D Voxel Art scene.

  ### 1. Analysis & Structural Fidelity
  - **Grid Mapping**: Mentally overlay a 3D grid onto the image. For every occupied cell in that grid, place a voxel.
  - **Composition**: Analyze the image deeply. Reconstruct the scene's composition accurately in 3D space.
  - **Colors**: You MUST sample the palette directly from the implied colors of the image. Use at least 8-12 distinct hex codes to capture the gradients and shading.
  - **Proportions**: Respect the aspect ratio and relative scale of objects in the image.

  ### 2. Configuration
  - **Resolution**: ${densityInstruction}
  - **Geometry**: ${complexityInstruction}
  - **Style**: ${materialInstruction}
  - **Animation**: ${animationInstruction}
  - **Camera**: Position the camera at (40, 30, 40) looking at (0, 0, 0). Ensure the object is centered and fully visible.

  ### 3. Technical Requirements (Strict)
  - **Performance**: You **MUST** use \`THREE.InstancedMesh\` for the voxels. Do not create thousands of individual Mesh objects.
  - **Code Structure**:
     - Use \`<script type="importmap">\` for Three.js (v0.160.0).
     - Use \`<script type="module">\` for the logic.
     - Handle window resize events.
     - Implement a smooth animation loop using \`requestAnimationFrame\`.
  - **Background**: Set a background color that perfectly matches the atmosphere of the image (e.g., dark for space, blue for sky).

  ### Output Format
  Return ONLY the raw HTML code. Do not wrap it in markdown blocks if possible, or use standard \`\`\`html blocks.
  `;
}

export const generateImage = async (prompt: string, aspectRatio: string = '1:1', optimize: boolean = true): Promise<string> => {
  try {
    let finalPrompt = prompt;

    // Apply the shortened optimization prompt if enabled
    if (optimize) {
      finalPrompt = `${IMAGE_SYSTEM_PROMPT}\n\nSubject: ${prompt}`;
    }

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash-image',
      contents: {
        parts: [
          {
            text: finalPrompt,
          },
        ],
      },
      config: {
        responseModalities: [
            'IMAGE',
        ],
        imageConfig: {
          aspectRatio: aspectRatio,
        },
      },
    });

    const part = response.candidates?.[0]?.content?.parts?.[0];
    if (part && part.inlineData) {
        const base64ImageBytes = part.inlineData.data;
        const mimeType = part.inlineData.mimeType || 'image/png';
        return `data:${mimeType};base64,${base64ImageBytes}`;
    } else {
      throw new Error("No image generated.");
    }
  } catch (error) {
    console.error("Image generation failed:", error);
    throw error;
  }
};

export const generateVoxelScene = async (
  imageBase64: string, 
  settings: VoxelSettings,
  onThoughtUpdate?: (thought: string) => void
): Promise<string> => {
  // Extract the base64 data part if it includes the prefix
  const base64Data = imageBase64.split(',')[1] || imageBase64;
  const mimeMatch = imageBase64.match(/^data:(.*?);base64,/);
  const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';

  let fullHtml = "";

  try {
    const response = await ai.models.generateContentStream({
      model: 'gemini-3-pro-preview',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: mimeType,
              data: base64Data
            }
          },
          {
            text: getVoxelPrompt(settings)
          }
        ]
      },
      config: {
        thinkingConfig: {
          includeThoughts: true,
          thinkingBudget: 4096 // Increased budget for complex analysis and animation logic
        },
      },
    });

    for await (const chunk of response) {
      const candidates = chunk.candidates;
      if (candidates && candidates[0] && candidates[0].content && candidates[0].content.parts) {
        for (const part of candidates[0].content.parts) {
          const p = part as any;
          
          if (p.thought) {
            if (onThoughtUpdate && p.text) {
              onThoughtUpdate(p.text);
            }
          } else {
            if (p.text) {
              fullHtml += p.text;
            }
          }
        }
      }
    }

    return extractHtmlFromText(fullHtml);

  } catch (error) {
    console.error("Voxel scene generation failed:", error);
    throw error;
  }
};