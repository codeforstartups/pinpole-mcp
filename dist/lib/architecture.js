"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createArchitectureGraph = createArchitectureGraph;
const node_crypto_1 = require("node:crypto");
function norm(s) {
    return s.toLowerCase().replace(/\s+/g, " ").trim();
}
function guessPattern(prompt) {
    const p = norm(prompt);
    if (p.includes("self-healing") ||
        p.includes("self healing") ||
        p.includes("remediat") ||
        p.includes("fault-tolerant") ||
        p.includes("fault tolerant") ||
        (p.includes("agent") && (p.includes("rag") || p.includes("recovery"))))
        return "self-healing-rag";
    if (p.includes("fan out") || p.includes("fanout") || p.includes("pub/sub"))
        return "fanout";
    if (p.includes("multi region") || p.includes("multi-region") || p.includes("route 53"))
        return "multi-region-edge";
    if (p.includes("fast path") || p.includes("sync") || p.includes("async path"))
        return "sync-fastpath-async-backend";
    return "ingest-buffer-process";
}
function node(serviceType, label, x, y, config = {}) {
    return {
        id: (0, node_crypto_1.randomUUID)(),
        serviceType,
        label,
        config,
        position: { x, y },
    };
}
function edge(source, target, label) {
    return { id: (0, node_crypto_1.randomUUID)(), source, target, label };
}
function createArchitectureGraph(input) {
    const pattern = input.pattern ?? guessPattern(input.prompt);
    // Coordinates: left-to-right, with vertical branches.
    if (pattern === "fanout") {
        const cf = node("cloudfront", "CloudFront", 0, 0);
        const api = node("api-gateway", "API Gateway (HTTP)", 220, 0);
        const ingress = node("lambda", "Ingress Lambda", 440, 0);
        const topic = node("sns", "SNS Topic", 660, 0);
        const q1 = node("sqs", "Queue A", 880, -140);
        const q2 = node("sqs", "Queue B", 880, 0);
        const q3 = node("sqs", "Queue C", 880, 140);
        const w1 = node("lambda", "Worker A", 1100, -140);
        const w2 = node("lambda", "Worker B", 1100, 0);
        const w3 = node("lambda", "Worker C", 1100, 140);
        const ddb = node("dynamodb", "DynamoDB", 1320, -80);
        const s3 = node("s3", "S3", 1320, 80);
        return {
            nodes: [cf, api, ingress, topic, q1, q2, q3, w1, w2, w3, ddb, s3],
            edges: [
                edge(cf.id, api.id),
                edge(api.id, ingress.id),
                edge(ingress.id, topic.id, "publish"),
                edge(topic.id, q1.id),
                edge(topic.id, q2.id),
                edge(topic.id, q3.id),
                edge(q1.id, w1.id, "poll"),
                edge(q2.id, w2.id, "poll"),
                edge(q3.id, w3.id, "poll"),
                edge(w1.id, ddb.id),
                edge(w2.id, ddb.id),
                edge(w3.id, s3.id),
            ],
        };
    }
    if (pattern === "multi-region-edge") {
        const r53 = node("route-53", "Route 53", 0, 0);
        const cf1 = node("cloudfront", "CloudFront (Region A)", 220, -120);
        const api1 = node("api-gateway", "API (A)", 440, -120);
        const l1 = node("lambda", "Lambda (A)", 660, -120);
        const ddb1 = node("dynamodb", "DynamoDB (A)", 880, -120);
        const cf2 = node("cloudfront", "CloudFront (Region B)", 220, 120);
        const api2 = node("api-gateway", "API (B)", 440, 120);
        const l2 = node("lambda", "Lambda (B)", 660, 120);
        const ddb2 = node("dynamodb", "DynamoDB (B)", 880, 120);
        return {
            nodes: [r53, cf1, api1, l1, ddb1, cf2, api2, l2, ddb2],
            edges: [
                edge(r53.id, cf1.id, "latency"),
                edge(r53.id, cf2.id, "latency"),
                edge(cf1.id, api1.id),
                edge(api1.id, l1.id),
                edge(l1.id, ddb1.id),
                edge(cf2.id, api2.id),
                edge(api2.id, l2.id),
                edge(l2.id, ddb2.id),
            ],
        };
    }
    if (pattern === "sync-fastpath-async-backend") {
        const cf = node("cloudfront", "CloudFront", 0, 0);
        const api = node("api-gateway", "API Gateway (HTTP)", 220, 0);
        const fast = node("lambda", "Fast Path Lambda", 440, -80);
        const buf = node("sqs", "SQS Buffer", 440, 80);
        const workers = node("lambda", "Async Workers", 660, 80);
        const ddb = node("dynamodb", "DynamoDB", 880, 0);
        const cache = node("elasticache", "ElastiCache", 880, -160);
        return {
            nodes: [cf, api, fast, buf, workers, ddb, cache],
            edges: [
                edge(cf.id, api.id),
                edge(api.id, fast.id, "sync"),
                edge(fast.id, ddb.id),
                edge(fast.id, cache.id),
                edge(fast.id, buf.id, "enqueue"),
                edge(buf.id, workers.id, "poll"),
                edge(workers.id, ddb.id),
            ],
        };
    }
    if (pattern === "self-healing-rag") {
        // Ingress
        const cf = node("cloudfront", "CloudFront", 0, 0);
        const api = node("api-gateway", "API Gateway (HTTP)", 220, 0, { apiName: "agent-api" });
        const orchestrator = node("lambda", "Agent Orchestrator", 440, 0, {
            memoryMB: 1024,
            timeoutSeconds: 60,
        });
        // RAG retrieval + LLM
        const kb = node("bedrock-knowledge-base", "RAG Vector Store", 440, -180);
        const llm = node("bedrock", "LLM (Bedrock)", 1100, -320);
        // Fan-out to agent workers
        const taskBus = node("sns", "Agent Task Bus", 660, 0);
        const qa = node("sqs", "Agent Queue A", 880, -150);
        const qb = node("sqs", "Agent Queue B", 880, 0);
        const qc = node("sqs", "Agent Queue C", 880, 150);
        const dlq = node("sqs", "Agent DLQ", 880, 320, { messageRetentionDays: 14 });
        const wa = node("lambda", "Agent A", 1100, -150, { timeoutSeconds: 120 });
        const wb = node("lambda", "Agent B", 1100, 0, { timeoutSeconds: 120 });
        const wc = node("lambda", "Agent C", 1100, 150, { timeoutSeconds: 120 });
        // State + artifacts
        const ddb = node("dynamodb", "Agent State", 1320, -60, { partitionKey: "agentId", sortKey: "runId" });
        const s3 = node("s3", "Artifacts", 1320, 80);
        // Self-healing control loop
        const alarms = node("cloudwatch", "Health Alarms", 1100, 300);
        const recoveryBus = node("eventbridge", "Recovery Bus", 1320, 300);
        const remediator = node("lambda", "Self-Healing Remediator", 1540, 300, {
            memoryMB: 512,
            timeoutSeconds: 60,
        });
        const reroutePipe = node("eventbridge-pipes", "DLQ Reroute Pipe", 1100, 460, {
            sourceType: "sqs",
            targetType: "lambda",
        });
        return {
            nodes: [
                cf, api, orchestrator, kb, llm, taskBus, qa, qb, qc, dlq,
                wa, wb, wc, ddb, s3, alarms, recoveryBus, remediator, reroutePipe,
            ],
            edges: [
                edge(cf.id, api.id),
                edge(api.id, orchestrator.id, "sync"),
                edge(orchestrator.id, kb.id, "retrieve"),
                edge(orchestrator.id, taskBus.id, "dispatch"),
                edge(taskBus.id, qa.id),
                edge(taskBus.id, qb.id),
                edge(taskBus.id, qc.id),
                edge(qa.id, wa.id, "poll"),
                edge(qb.id, wb.id, "poll"),
                edge(qc.id, wc.id, "poll"),
                edge(wa.id, llm.id, "invoke"),
                edge(wb.id, llm.id, "invoke"),
                edge(wc.id, llm.id, "invoke"),
                edge(wa.id, ddb.id),
                edge(wb.id, ddb.id),
                edge(wc.id, s3.id),
                // Health monitoring → alarm → recovery bus → remediation
                edge(wa.id, alarms.id, "monitor"),
                edge(wb.id, alarms.id, "monitor"),
                edge(wc.id, alarms.id, "monitor"),
                edge(alarms.id, recoveryBus.id, "alarm"),
                edge(recoveryBus.id, remediator.id, "trigger"),
                edge(remediator.id, orchestrator.id, "re-provision"),
                // Failed agent messages → DLQ → Pipe → back to orchestrator
                edge(dlq.id, reroutePipe.id, "source"),
                edge(reroutePipe.id, orchestrator.id, "reroute"),
            ],
        };
    }
    // ingest-buffer-process (default)
    {
        const cf = node("cloudfront", "CloudFront", 0, 0);
        const api = node("api-gateway", "API Gateway (HTTP)", 220, 0);
        const ingress = node("lambda", "Ingest Lambda", 440, 0);
        const stream = node("kinesis", "Kinesis Stream", 660, 0);
        const consumers = node("lambda", "Stream Consumers", 880, 0);
        const ddb = node("dynamodb", "DynamoDB", 1100, -80);
        const s3 = node("s3", "S3", 1100, 80);
        return {
            nodes: [cf, api, ingress, stream, consumers, ddb, s3],
            edges: [
                edge(cf.id, api.id),
                edge(api.id, ingress.id),
                edge(ingress.id, stream.id, "put"),
                edge(stream.id, consumers.id, "poll"),
                edge(consumers.id, ddb.id),
                edge(consumers.id, s3.id),
            ],
        };
    }
}
