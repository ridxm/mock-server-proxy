#!/bin/bash

echo "🚀 Testing mock-server-proxy"
echo "================================"

# Start the server in the background
echo "Starting server..."
node bin/json-mock-server.js --dir ./mocks --port 5050 --verbose &
SERVER_PID=$!

# Wait for server to start
sleep 2

echo ""
echo "📁 Testing mock endpoints:"
echo "------------------------"

echo "1. GET /users/42 (dynamic parameter)"
curl -s http://localhost:5050/users/42 | jq .

echo ""
echo "2. GET /search?q=hello&page=2 (query parameters)"
curl -s "http://localhost:5050/search?q=hello&page=2" | jq .

echo ""
echo "3. POST /auth/login (authentication)"
curl -s -X POST http://localhost:5050/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"test","password":"test"}' | jq .

echo ""
echo "4. GET /feed/posts/123/comments (wildcard route)"
curl -s http://localhost:5050/feed/posts/123/comments | jq .

echo ""
echo "5. GET /nonexistent (404 when no mock exists)"
curl -s http://localhost:5050/nonexistent | jq .

echo ""
echo "🔄 Testing proxy functionality:"
echo "-----------------------------"

# Kill the current server and start with proxy
kill $SERVER_PID
sleep 1

echo "Starting server with proxy..."
node bin/json-mock-server.js --dir ./mocks --port 5050 --proxy https://httpbin.org --verbose &
SERVER_PID=$!
sleep 2

echo "6. GET /get (proxied to httpbin.org)"
curl -s http://localhost:5050/get | jq .

echo ""
echo "💾 Testing record functionality:"
echo "------------------------------"

# Kill the current server and start with record mode
kill $SERVER_PID
sleep 1

echo "Starting server with record mode..."
node bin/json-mock-server.js --dir ./mocks --port 5050 --proxy https://httpbin.org --record --verbose &
SERVER_PID=$!
sleep 2

echo "7. GET /uuid (recorded from httpbin.org)"
curl -s http://localhost:5050/uuid | jq .

echo ""
echo "8. GET /uuid (served from recorded mock)"
curl -s http://localhost:5050/uuid | jq .

# Clean up
kill $SERVER_PID
echo ""
echo "✅ All tests completed!"
