import { GoogleGenAI, Type, FunctionDeclaration, Part } from '@google/genai';
const ai = new GoogleGenAI({ apiKey: 'demo' });
console.log('API init');
const chat = ai.chats.create({ model: 'gemini-2.5-flash' });
const parts: Part[] = [{ text: "test" }];
chat.sendMessage({ message: parts }).catch(e => console.log(e.message));
