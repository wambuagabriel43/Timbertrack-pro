import { GoogleGenAI, Type, FunctionDeclaration, Part } from '@google/genai';
const ai = new GoogleGenAI({ apiKey: 'demo' });
console.log('API init');
const chat = ai.chats.create({ model: 'gemini-2.5-flash' });
chat.sendMessage({ message: [{ functionResponse: { name: 'foo', response: { foo: 'bar'} } }] }).catch(e => console.log(e.message));
