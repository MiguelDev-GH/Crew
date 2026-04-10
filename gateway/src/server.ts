import express from 'express';
import cors from 'cors';
import chatRouter from './routes/chat';
import agentsRouter from './routes/agents';

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

app.use('/api', chatRouter);
app.use('/api/agents', agentsRouter);

app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok' });
});

app.listen(PORT, () => {
  console.log(`Gateway proxy server listening on port ${PORT}`);
});
