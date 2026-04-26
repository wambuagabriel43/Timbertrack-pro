# Use Node.js 20 based image
FROM node:20-alpine

# Set the working directory in the container
WORKDIR /app

# Copy package.json and package-lock.json
COPY package*.json ./

# Install dependencies
RUN npm install

# Copy the rest of the application files
COPY . .

# Build the Vite application for production
RUN npm run build

# Expose port 3000 where the app runs
EXPOSE 3000

# Start the Node.js server
CMD ["npm", "start"]
