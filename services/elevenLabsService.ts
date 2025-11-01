// Using a proxy to bypass browser CORS restrictions for client-side API calls.
// Switched to a more reliable CORS proxy to resolve persistent "Failed to fetch" errors.
const PROXY_URL = "https://corsproxy.io/?";
const ELEVENLABS_API_URL = "https://api.elevenlabs.io/v1/text-to-speech/21m00Tcm4TlvDq8ikWAM"; // Voice: Rachel

export const generateAudio = async (text: string, apiKey: string): Promise<string> => {
    if (!apiKey) {
        throw new Error("ElevenLabs API key is required.");
    }

    // The destination URL must be encoded when using this proxy.
    const targetUrl = `${PROXY_URL}${encodeURIComponent(ELEVENLABS_API_URL)}`;

    try {
        const response = await fetch(targetUrl, {
            method: 'POST',
            headers: {
                'Accept': 'audio/mpeg',
                'Content-Type': 'application/json',
                'xi-api-key': apiKey
            },
            body: JSON.stringify({
                text: text,
                model_id: 'eleven_multilingual_v2',
                voice_settings: {
                    stability: 0.5,
                    similarity_boost: 0.75
                }
            })
        });

        if (!response.ok) {
            try {
                 const errorData = await response.json();
                 throw new Error(`ElevenLabs API error: ${errorData.detail?.message || response.statusText}`);
            } catch (e) {
                // This will catch network errors or cases where the response is not valid JSON
                throw new Error(`API request failed with status ${response.status}: ${response.statusText}`);
            }
        }

        const audioBlob = await response.blob();
        return URL.createObjectURL(audioBlob);

    } catch (error) {
        console.error("Error generating audio with ElevenLabs:", error);
        if (error instanceof Error) {
            throw new Error(`Failed to generate audio: ${error.message}`);
        }
        throw new Error("An unknown error occurred while generating audio.");
    }
};