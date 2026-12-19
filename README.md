# DudeBot 🤖

DudeBot helps new hires look up workplace policies, check the sources behind answers and track onboarding tasks. Try asking “How do I apply for leave?” and compare the answer with the sample policy.

[Open the demo](https://dudebot-mauve.vercel.app) · [Browse the knowledge base](server/knowledge_base.js) · [Run the API locally](#quick-start)

**Developed by:** [@shreyaxgarg](https://github.com/shreyaxgarg) & [@kkschauhan](https://github.com/kkschauhan)

## ✨ Key Features

### 🧠 RAG-Powered Intelligence
- **Knowledge Base Integration**: Answers based on comprehensive company policies and procedures
- **Source Citations**: Every response includes exact sources and confidence scores
- **Context-Aware Responses**: AI understands workplace context and provides relevant information
- **Multi-Modal Search**: Search across HR, IT, Facilities, and Benefits documentation

### 🎤 Voice & Text Interface
- **Voice Input**: Speak your questions naturally using browser speech recognition
- **Modern UI**: Professional, responsive design with dark/light theme support
- **Real-time Typing Indicators**: See when DudeBot is processing your request
- **Quick Actions**: One-click access to common workplace queries

### 📚 Comprehensive Knowledge Base
- **HR Policies**: Leave policies, benefits, compensation, and employee procedures
- **IT Support**: Password resets, equipment requests, software support
- **Facilities**: Office hours, cafeteria, gym, meeting rooms, and amenities
- **Transportation**: Cab services, parking, and commute information
- **BYOD Policies**: Bring Your Own Device guidelines and security requirements

## 🛠️ Tech Stack

- **Frontend**: Modern HTML5, CSS3, JavaScript (ES6+)
- **Backend**: Node.js, Express.js
- **AI**: Groq API with RAG integration
- **Knowledge Base**: Structured JSON-based document system
- **Voice Recognition**: Web Speech API
- **Styling**: CSS Custom Properties with dark/light theme support
- **Hosting**: Vercel-ready deployment

## Quick Start

### Run the API locally

Use Node.js 18 or later and npm. You can search the sample knowledge base without a model key.

```bash
git clone https://github.com/kkschauhan/Dudebot.git
cd Dudebot/server
npm ci
npm start
```

Open [the category list](http://localhost:5000/api/categories) or [search for leave policies](http://localhost:5000/api/search?q=leave). The local server runs the API. For the chat interface, use the [hosted demo](https://dudebot-mauve.vercel.app).

### Environment variables

For model responses, set `GROQ_API_KEY` in the server environment or in a local `server/.env` file, then restart the server. Keep the key out of version control and client code. The API uses port 5000 unless you set `PORT`.

## 🔌 API Endpoints

### Chat & RAG
- `POST /api/chat` - Send message to DudeBot with RAG integration
- `GET /api/categories` - Get available knowledge base categories
- `GET /api/search?q=query` - Search knowledge base directly

### Response Format
```json
{
  "reply": "AI-generated response based on knowledge base",
  "sources": [
    {
      "title": "Leave Policies",
      "confidence": 95,
      "type": "document"
    }
  ],
  "knowledgeUsed": true
}
```

## Deployment

Import the repository root into Vercel and set `GROQ_API_KEY` in the project environment. The [Vercel configuration](vercel.json) routes API requests to [the server](server/index.js) and serves the [chat interface](client/index.html) at the site root.

## 🎯 Usage Examples

### Sample Queries
- "How do I reset my password?"
- "What are the leave policies for sick days?"
- "How can I book transport for late night work?"
- "What benefits am I eligible for?"
- "Tell me about the BYOD policy"
- "How do I update my cab pickup address?"

### Voice Commands
Click the microphone button and speak naturally:
- "Check my leave balance"
- "Contact IT support"
- "What are the cafeteria timings?"

## 📊 Knowledge Base Coverage

The system includes comprehensive information about:
- **HR**: Leave policies, benefits, compensation, employee procedures
- **IT**: Password resets, equipment requests, software support, BYOD policies
- **Facilities**: Office hours, cafeteria, gym, meeting rooms, parking
- **Transportation**: Cab services, address updates, late night transport
- **Benefits**: Health insurance, flexible benefits, life insurance

## Contributing

1. Fork the repository
2. Create a feature branch
3. Commit your changes
4. Push to the branch
5. Create a Pull Request

## License

MIT License.

## Support

For questions or support, please open an issue in the repository.
