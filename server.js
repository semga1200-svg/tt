const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const os = require('os');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
    cors: {
        origin: "*",
        methods: ["GET", "POST"]
    }
});

// Хранилище пользователей
const users = new Map(); // socket.id -> { username, isKays, ip }

// Получаем локальный IP сервера
function getLocalIP() {
    const interfaces = os.networkInterfaces();
    for (const name of Object.keys(interfaces)) {
        for (const iface of interfaces[name]) {
            if (iface.family === 'IPv4' && !iface.internal) {
                return iface.address;
            }
        }
    }
    return 'localhost';
}

app.use(express.static(path.join(__dirname, '/')));

app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

// API для получения статистики
app.get('/api/stats', (req, res) => {
    res.json({
        usersOnline: users.size,
        serverTime: new Date().toISOString(),
        serverIP: getLocalIP()
    });
});

io.on('connection', (socket) => {
    console.log(`🌍 Новое подключение из ${socket.handshake.address}`);

    // Отправляем приветственное сообщение
    socket.emit('welcome', {
        message: 'Добро пожаловать в глобальный чат!',
        yourIP: socket.handshake.address
    });

    // Обработка регистрации
    socket.on('register user', (username) => {
        // Проверка на уникальность
        let isTaken = false;
        let kaysExists = false;
        
        for (let [id, user] of users) {
            if (user.username === username) {
                isTaken = true;
            }
            if (user.username === 'kays') {
                kaysExists = true;
            }
        }

        // Проверка: если кто-то пытается зарегистрироваться как kays, но kays уже есть
        if (username === 'kays' && kaysExists) {
            socket.emit('registration error', '❌ Ник @kays уже занят и не может быть повторен!');
            return;
        }

        if (isTaken) {
            socket.emit('registration error', 'Это имя уже используется');
            return;
        }

        // Регистрируем пользователя
        const isKays = (username === 'kays');
        const userData = { 
            username, 
            isKays,
            ip: socket.handshake.address,
            country: 'Unknown', // Можно добавить определение страны по IP
            joinTime: new Date().toISOString()
        };
        
        users.set(socket.id, userData);

        // Сообщаем клиенту об успехе
        socket.emit('registration success', userData);

        // Если это kays, отправляем специальное уведомление
        if (isKays) {
            io.emit('system message', {
                text: '✨ @kays присоединился к чату! Он может дарить подарки! ✨',
                type: 'special'
            });
        } else {
            io.emit('system message', {
                text: `👤 ${username} присоединился к чату`,
                type: 'normal'
            });
        }

        // Обновляем список пользователей для всех
        const userList = Array.from(users.values()).map(u => u.username);
        io.emit('update user list', userList);

        console.log(`✅ Зарегистрирован: ${username} (kays: ${isKays}) из ${socket.handshake.address}`);
    });

    // Обработка сообщений
    socket.on('chat message', (msgData) => {
        const user = users.get(socket.id);
        if (user) {
            msgData.username = user.username;
            msgData.isKays = user.isKays;
            msgData.timestamp = new Date().toLocaleTimeString();
            
            // Логируем сообщение
            console.log(`💬 ${user.username}: ${msgData.text}`);
            
            // Рассылаем всем
            io.emit('chat message', msgData);
        }
    });

    // Отправка подарков (только для kays)
    socket.on('send gift', (giftData) => {
        const user = users.get(socket.id);
        if (user && user.isKays) {
            const giftMessage = {
                text: `🎁 ПОДАРОК: ${giftData.gif} от @kays для всех! 🎁`,
                username: 'kays',
                isKays: true,
                timestamp: new Date().toLocaleTimeString(),
                isGift: true
            };
            
            io.emit('chat message', giftMessage);
            console.log(`🎁 @kays отправил подарок: ${giftData.gif}`);
            
            // Подтверждение для kays
            socket.emit('gift sent', { success: true, gift: giftData.gif });
        } else {
            socket.emit('gift error', '❌ Только @kays может отправлять подарки!');
        }
    });

    // Поиск пользователей
    socket.on('search users', (searchTerm) => {
        const user = users.get(socket.id);
        if (user) {
            const allUsers = Array.from(users.values()).map(u => u.username);
            const filtered = allUsers.filter(username => 
                username.toLowerCase().includes(searchTerm.toLowerCase())
            );
            socket.emit('search results', filtered);
        }
    });

    // Отключение
    socket.on('disconnect', () => {
        const user = users.get(socket.id);
        if (user) {
            console.log(`❌ ${user.username} отключился`);
            
            if (user.username === 'kays') {
                io.emit('system message', {
                    text: '👋 @kays покинул чат. Подарки временно недоступны.',
                    type: 'special'
                });
            } else {
                io.emit('system message', {
                    text: `👋 ${user.username} покинул чат`,
                    type: 'normal'
                });
            }
            
            users.delete(socket.id);
            
            const userList = Array.from(users.values()).map(u => u.username);
            io.emit('update user list', userList);
        }
    });
});

// Запускаем сервер на всех интерфейсах
const PORT = process.env.PORT || 3000;
const HOST = '0.0.0.0'; // Слушаем все сетевые интерфейсы

server.listen(PORT, HOST, () => {
    const localIP = getLocalIP();
    console.log('\n🚀 МЕССЕНДЖЕР ЗАПУЩЕН!');
    console.log('📡 Доступен по адресам:');
    console.log(`   • Локально: http://localhost:${PORT}`);
    console.log(`   • В сети: http://${localIP}:${PORT}`);
    console.log(`   • Для других устройств: http://<ВАШ_IP>:${PORT}`);
    console.log('\n✨ Особые возможности:');
    console.log('   • @kays - радужный ник и синяя галочка');
    console.log('   • Только @kays может дарить GIF-подарки');
    console.log('   • Работает из любой точки мира');
    console.log('   • Поиск по пользователям');
    console.log('\n📊 Статистика: http://' + localIP + ':' + PORT + '/api/stats\n');
});