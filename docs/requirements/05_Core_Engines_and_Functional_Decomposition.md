# BidScale AI – Functional Decomposition Diagram (Tech-Focused Pitch)

> Scale opportunities, not headcount.

Tài liệu này tái cấu trúc cây phân rã chức năng (FDD) của **BidScale AI** theo góc độ **kỹ thuật (engineering)** nhằm phục vụ trình bày gọi vốn với nhà đầu tư tech/CTO. Các sơ đồ dưới đây giữ nguyên quan hệ phân cấp cha–con (`---`), đồng nhất tên gọi giữa Level 2 và Level 3, đồng thời tách bạch rõ phạm vi **sản phẩm (FR-01–61)** và **Future Roadmap (FR-62, FR-63)**.

---

## 1. Tổng quan quy mô & 4 tầng kỹ thuật (Slide 1)

* **Quy mô:** 8 nhóm chức năng Level 1 · 50 module Level 2 · 61 FR (`FR-01–61`)
* **Phạm vi lõi (Level 3):** 3 động cơ tạo khác biệt (`3`, `4`, `5`) với tổng cộng 54 nhánh lá chi tiết.

| Tầng kỹ thuật | Nhóm FDD & phạm vi FR | Trọng tâm kỹ thuật |
|---|---|---|
| **Layer 1 · Data & Extraction** | `1. Enterprise Management` (FR-01–08)<br>`2. Opportunity Management` (FR-09–14) | Versioning & hiệu lực tài liệu (`1.6`), trích xuất & phân loại yêu cầu (`2.4–2.5`), quản lý bản sửa đổi (`2.6`) |
| **Layer 2 · Core Intelligence Engines** | `3. Capability Assessment` (FR-15–21, FR-26)<br>`4. Cross-tender Intelligence` (FR-22, FR-27–31) | Matching đa chiều & kiểm chứng bằng chứng (`3.2`), rã task & gom nhóm tác vụ dùng chung giữa nhiều hồ sơ (`4.1–4.4`) |
| **Layer 3 · Optimization & Execution** | `5. Resource Optimization` (FR-23–25, FR-32–34)<br>`6. Bid Execution & Quality` (FR-35–38, FR-40–48) | Tối ưu danh mục theo ràng buộc năng lực/kỹ năng (`5.3–5.4`), mô phỏng kịch bản (`5.5`), điều phối AI – chuyên gia (`6.1–6.2`) |
| **Layer 4 · Reliability & Feedback Loop** | `7. Continuous Learning` (FR-49–52, FR-39)<br>`8. Administration & Analytics` (FR-53–61) | Thu nạp và loại bỏ tri thức lỗi thời (`7.3`, `7.5`), xử lý lỗi pipeline AI (`8.5`), audit log & vòng đời dữ liệu (`8.6`) |

```mermaid
flowchart TB
    ROOT["0. BidScale AI<br/>8 Groups · 50 Modules · FR-01–61"]

    subgraph L1["Layer 1 · Data & Extraction"]
        direction LR
        G1["1. Enterprise Management<br/>FR-01–08"]
        G2["2. Opportunity Management<br/>FR-09–14"]
    end

    subgraph L2["Layer 2 · Core Intelligence Engines"]
        direction LR
        G3["3. Capability Assessment<br/>(BidExpand) · FR-15–21, FR-26"]
        G4["4. Cross-tender Intelligence<br/>(Core Innovation) · FR-22, FR-27–31"]
    end

    subgraph L3["Layer 3 · Optimization & Execution"]
        direction LR
        G5["5. Resource Optimization<br/>FR-23–25, FR-32–34"]
        G6["6. Bid Execution & Quality<br/>FR-35–38, FR-40–48"]
    end

    subgraph L4["Layer 4 · Reliability & Feedback Loop"]
        direction LR
        G7["7. Continuous Learning<br/>FR-49–52, FR-39"]
        G8["8. Administration & Analytics<br/>FR-53–61"]
    end

    subgraph RM["Future Roadmap (Outside MVP)"]
        direction LR
        F63["FR-62 · Auto Submission"]
        F64["FR-63 · Win Probability Prediction"]
    end

    ROOT --- L1
    ROOT --- L2
    ROOT --- L3
    ROOT --- L4
    ROOT -.- RM

    classDef root fill:#0f172a,stroke:#0f172a,color:#f8fafc,font-weight:bold
    classDef data fill:#f1f5f9,stroke:#64748b,color:#0f172a
    classDef core fill:#dbeafe,stroke:#2563eb,stroke-width:2px,color:#0f172a,font-weight:bold
    classDef opt fill:#dcfce7,stroke:#16a34a,stroke-width:2px,color:#0f172a,font-weight:bold
    classDef rel fill:#f3f4f6,stroke:#6b7280,color:#0f172a
    classDef future fill:#ffffff,stroke:#94a3b8,stroke-dasharray:5 5,color:#475569

    class ROOT root
    class G1,G2 data
    class G3,G4 core
    class G5,G6 opt
    class G7,G8 rel
    class F63,F64 future

    style L1 fill:#f8fafc,stroke:#94a3b8,stroke-width:1.5px,color:#0f172a
    style L2 fill:#eff6ff,stroke:#3b82f6,stroke-width:2px,color:#1e3a8a
    style L3 fill:#f0fdf4,stroke:#22c55e,stroke-width:2px,color:#14532d
    style L4 fill:#f8fafc,stroke:#94a3b8,stroke-width:1.5px,color:#0f172a
    style RM fill:#ffffff,stroke:#94a3b8,stroke-width:1.5px,stroke-dasharray:5 5,color:#475569
```

---

## 2. Toàn cảnh phạm vi Level 2 – 50 Modules (Slide 2 / Phụ lục)

Tên các chức năng con của nhóm `3`, `4`, `5` đã được chuẩn hóa ngắn gọn để đồng bộ hoàn toàn với cây Level 3.

```mermaid
flowchart TB
    ROOT["0. BidScale AI · Complete Level 2 Scope (50 Modules)"]

    subgraph L1["Layer 1 · Data & Extraction"]
        direction LR
        G1["1. Enterprise Management"]
        G1 --- B1["1.1. Manage organization & workspace"]
        G1 --- B2["1.2. Manage users & permissions"]
        G1 --- B3["1.3. Manage company capabilities"]
        G1 --- B4["1.4. Manage internal documents & evidence"]
        G1 --- B5["1.5. Verify capability information"]
        G1 --- B6["1.6. Manage document versions & validity"]

        G2["2. Opportunity Management"]
        G2 --- C1["2.1. Discover & import tender opportunities"]
        G2 --- C2["2.2. Search, filter & track tenders"]
        G2 --- C3["2.3. Recommend relevant opportunities"]
        G2 --- C4["2.4. Extract tender requirements"]
        G2 --- C5["2.5. Classify & verify requirements"]
        G2 --- C6["2.6. Manage tender amendments"]
    end

    subgraph L2["Layer 2 · Core Intelligence Engines"]
        direction LR
        G3["3. Capability Assessment"]
        G3 --- D1["3.1. Capability Matching"]
        G3 --- D2["3.2. Evidence Validation"]
        G3 --- D3["3.3. Gap Detection"]
        G3 --- D4["3.4. Gap Resolution"]
        G3 --- D5["3.5. Delivery Feasibility"]
        G3 --- D6["3.6. Qualification"]

        G4["4. Cross-tender Intelligence"]
        G4 --- E1["4.1. Task Decomposition"]
        G4 --- E2["4.2. Similarity Detection"]
        G4 --- E3["4.3. Reusability Validation"]
        G4 --- E4["4.4. Shared Tasks"]
        G4 --- E5["4.5. Unique Tasks"]
        G4 --- E6["4.6. Workload Calculation"]
    end

    subgraph L3["Layer 3 · Optimization & Execution"]
        direction LR
        G5["5. Resource Optimization"]
        G5 --- F1["5.1. Resource Configuration"]
        G5 --- F2["5.2. Effort Estimation"]
        G5 --- F3["5.3. Capacity Calculation"]
        G5 --- F4["5.4. Portfolio Optimization"]
        G5 --- F5["5.5. Scenario Simulation"]
        G5 --- F6["5.6. Allocation and Approval"]

        G6["6. Bid Execution & Quality Assurance"]
        G6 --- H61["6.1. Automate standard tasks"]
        G6 --- H62["6.2. Route tasks to human specialists"]
        G6 --- H63["6.3. Track tasks, deadlines & actual effort"]
        G6 --- H64["6.4. Prepare & assemble bid documents"]
        G6 --- H65["6.5. Analyze costs & pricing scenarios"]
        G6 --- H66["6.6. Validate compliance & consistency"]
        G6 --- H67["6.7. Review & approve bid packages"]
        G6 --- H68["6.8. Export & track submissions"]
    end

    subgraph L4["Layer 4 · Reliability & Feedback Loop"]
        direction LR
        G7["7. Continuous Learning"]
        G7 --- K1["7.1. Record bidding outcomes"]
        G7 --- K2["7.2. Analyze win-loss results"]
        G7 --- K3["7.3. Capture verified knowledge"]
        G7 --- K4["7.4. Retrieve & reuse historical knowledge"]
        G7 --- K5["7.5. Invalidate outdated knowledge"]
        G7 --- K6["7.6. Reassess future opportunities"]

        G8["8. Administration & Analytics"]
        G8 --- I1["8.1. Monitor bidding performance"]
        G8 --- I2["8.2. Monitor resource utilization"]
        G8 --- I3["8.3. Measure productivity & business impact"]
        G8 --- I4["8.4. Manage notifications & collaboration"]
        G8 --- I5["8.5. Manage AI integrations & processing errors"]
        G8 --- I6["8.6. Manage data lifecycle & audit logs"]
    end

    ROOT --- L1
    ROOT --- L2
    ROOT --- L3
    ROOT --- L4

    classDef root fill:#0f172a,stroke:#0f172a,color:#f8fafc,font-weight:bold
    classDef grp fill:#1e293b,stroke:#1e293b,color:#f8fafc,font-weight:bold
    classDef coreGrp fill:#1d4ed8,stroke:#1e40af,color:#ffffff,font-weight:bold
    classDef leaf fill:#ffffff,stroke:#cbd5e1,color:#0f172a
    classDef coreLeaf fill:#eff6ff,stroke:#93c5fd,color:#0f172a

    class ROOT root
    class G1,G2,G6,G7,G8 grp
    class G3,G4,G5 coreGrp
    class B1,B2,B3,B4,B5,B6,C1,C2,C3,C4,C5,C6,H61,H62,H63,H64,H65,H66,H67,H68,K1,K2,K3,K4,K5,K6,I1,I2,I3,I4,I5,I6 leaf
    class D1,D2,D3,D4,D5,D6,E1,E2,E3,E4,E5,E6,F1,F2,F3,F4,F5,F6 coreLeaf

    style L1 fill:#f8fafc,stroke:#94a3b8,color:#0f172a
    style L2 fill:#eff6ff,stroke:#3b82f6,stroke-width:2px,color:#1e3a8a
    style L3 fill:#f0fdf4,stroke:#22c55e,stroke-width:2px,color:#14532d
    style L4 fill:#f8fafc,stroke:#94a3b8,color:#0f172a
```

---

## 3. Deep Dive #1: Capability Assessment Engine – BidExpand (Slide 3)

**Điểm nhấn kỹ thuật:** Không đưa ra kết luận cảm tính; hệ thống kết hợp matching đa chiều, kiểm chứng tính hợp lệ/nguồn gốc bằng chứng (`3.2`), phân loại 4 dạng thiếu hụt (`3.3`) và bắt buộc rào chắn phê duyệt từ con người (`3.6`).

```mermaid
flowchart LR
    A["3. Capability Assessment<br/>(BidExpand · FR-15–21, FR-26)"]
    A --- B["3.1. Capability Matching"]
    A --- C["3.2. Evidence Validation"]
    A --- D["3.3. Gap Detection"]
    A --- E["3.4. Gap Resolution"]
    A --- F["3.5. Delivery Feasibility"]
    A --- G["3.6. Qualification"]

    B --- B1["Match products"]
    B --- B2["Match personnel"]
    B --- B3["Match experience"]

    C --- C1["Check validity"]
    C --- C2["Check applicability"]
    C --- C3["Verify source"]

    D --- D1["Evidence gap"]
    D --- D2["Resource gap"]
    D --- D3["Capability gap"]
    D --- D4["Information gap"]

    E --- E1["Retrieve existing evidence"]
    E --- E2["Find alternative solutions"]
    E --- E3["Recommend additional resources"]
    E --- E4["Verify proposed resolution"]

    F --- F1["Check supply capacity"]
    F --- F2["Check financial capacity"]

    G --- G1["Recommend Bid / No-bid"]
    G --- G2["Human approval"]

    classDef root fill:#0f172a,stroke:#0f172a,color:#f8fafc,font-weight:bold
    classDef l2 fill:#1d4ed8,stroke:#1e40af,color:#ffffff,font-weight:bold
    classDef leaf fill:#f8fafc,stroke:#cbd5e1,color:#0f172a
    classDef check fill:#fef3c7,stroke:#d97706,stroke-width:1.5px,color:#78350f,font-weight:bold

    class A root
    class B,C,D,E,F,G l2
    class B1,B2,B3,D1,D2,D3,D4,E1,E2,E3,E4,F1,F2,G1 leaf
    class C1,C2,C3,G2 check
```

---

## 4. Deep Dive #2: Cross-tender Intelligence – Core Innovation (Slide 4)

**Điểm nhấn kỹ thuật:** Chuyển hóa nhiều hồ sơ thầu độc lập thành đồ thị công việc chung thông qua rã task có input/output rõ ràng, kiểm định ràng buộc tái sử dụng (`4.3`), tách biệt *Shared vs Unique tasks* và định lượng chính xác giờ công tiết kiệm được (`4.6`).

```mermaid
flowchart LR
    A["4. Cross-tender Intelligence<br/>(Core Innovation · FR-22, FR-27–31)"]
    A --- B["4.1. Task Decomposition"]
    A --- C["4.2. Similarity Detection"]
    A --- D["4.3. Reusability Validation"]
    A --- E["4.4. Shared Tasks"]
    A --- F["4.5. Unique Tasks"]
    A --- G["4.6. Workload Calculation"]

    B --- B1["Identify required actions"]
    B --- B2["Define inputs and outputs"]

    C --- C1["Compare requirements"]
    C --- C2["Compare task outputs"]
    C --- C3["Group similar tasks"]

    D --- D1["Validate technical constraints"]
    D --- D2["Validate evidence applicability"]
    D --- D3["Evaluate reuse feasibility"]

    E --- E1["Create shared task"]
    E --- E2["Link multiple tenders"]
    E --- E3["Define reusable output"]

    F --- F1["Preserve unique work"]
    F --- F2["Define customization"]
    F --- F3["Define individual review"]

    G --- G1["Calculate baseline effort"]
    G --- G2["Calculate optimized effort"]
    G --- G3["Calculate net hours saved"]

    classDef root fill:#0f172a,stroke:#0f172a,color:#f8fafc,font-weight:bold
    classDef l2 fill:#0284c7,stroke:#0369a1,color:#ffffff,font-weight:bold
    classDef leaf fill:#f8fafc,stroke:#cbd5e1,color:#0f172a
    classDef key fill:#e0f2fe,stroke:#0284c7,stroke-width:1.5px,color:#0c4a6e,font-weight:bold

    class A root
    class B,C,D,E,F,G l2
    class B1,B2,C1,C2,C3,E1,E2,E3,F1,F2,F3 leaf
    class D1,D2,D3,G1,G2,G3 key
```

---

## 5. Deep Dive #3: Resource & Portfolio Optimization (Slide 5)

**Điểm nhấn kỹ thuật:** Bài toán tối ưu hóa có ràng buộc (constraint optimization) dựa trên kỹ năng, giờ công và xung đột nguồn lực thực tế, hỗ trợ tối ưu song song số lượng/giá trị gói thầu kèm khả năng giải thích quyết định (`5.4`) và mô phỏng kịch bản (`5.5`).

```mermaid
flowchart LR
    A["5. Resource Optimization<br/>(FR-23–25, FR-32–34)"]
    A --- B["5.1. Resource Configuration"]
    A --- C["5.2. Effort Estimation"]
    A --- D["5.3. Capacity Calculation"]
    A --- E["5.4. Portfolio Optimization"]
    A --- F["5.5. Scenario Simulation"]
    A --- G["5.6. Allocation and Approval"]

    B --- B1["Configure employees"]
    B --- B2["Configure skills"]
    B --- B3["Configure working hours"]

    C --- C1["Estimate shared effort"]
    C --- C2["Estimate unique effort"]
    C --- C3["Estimate review effort"]

    D --- D1["Calculate remaining hours"]
    D --- D2["Check skill availability"]
    D --- D3["Detect workload conflicts"]

    E --- E1["Maximize feasible bids"]
    E --- E2["Maximize expected value"]
    E --- E3["Validate constraints"]
    E --- E4["Explain tender selection"]

    F --- F1["Adjust available resources"]
    F --- F2["Adjust tender priorities"]
    F --- F3["Compare portfolios"]

    G --- G1["Approve portfolio"]
    G --- G2["Assign resources"]
    G --- G3["Revalidate allocation"]

    classDef root fill:#0f172a,stroke:#0f172a,color:#f8fafc,font-weight:bold
    classDef l2 fill:#15803d,stroke:#166534,color:#ffffff,font-weight:bold
    classDef leaf fill:#f8fafc,stroke:#cbd5e1,color:#0f172a
    classDef key fill:#dcfce7,stroke:#16a34a,stroke-width:1.5px,color:#14532d,font-weight:bold

    class A root
    class B,C,D,E,F,G l2
    class B1,B2,B3,C1,C2,C3,D1,D2,D3,F1,F2,F3,G1,G2,G3 leaf
    class E1,E2,E3,E4 key
```

---

## 6. Độ tin cậy, Human-in-the-loop & Audit (Slide 6)

Trích lọc các module quan trọng nhất từ nhóm `6`, `7`, `8` để cho thấy thiết kế hướng tới vận hành thực tế: phân luồng AI/chuyên gia, kiểm tra tuân thủ, loại bỏ tri thức lỗi thời và quản lý lỗi/audit log.

```mermaid
flowchart TB
    ROOT["Reliability by Design<br/>(Selected from Groups 6, 7, 8)"]

    subgraph EXEC["Human-AI Execution & QA (Group 6)"]
        direction LR
        H61["6.1. Automate standard tasks"]
        H62["6.2. Route tasks to human specialists"]
        H66["6.6. Validate compliance & consistency"]
        H67["6.7. Review & approve bid packages"]
    end

    subgraph KNOW["Knowledge Integrity (Group 7)"]
        direction LR
        K3["7.3. Capture verified knowledge"]
        K5["7.5. Invalidate outdated knowledge"]
    end

    subgraph OPS["AI Operations & Auditability (Group 8)"]
        direction LR
        I5["8.5. Manage AI integrations & processing errors"]
        I6["8.6. Manage data lifecycle & audit logs"]
    end

    ROOT --- EXEC
    ROOT --- KNOW
    ROOT --- OPS

    classDef root fill:#0f172a,stroke:#0f172a,color:#f8fafc,font-weight:bold
    classDef item fill:#ffffff,stroke:#64748b,color:#0f172a
    class ROOT root
    class H61,H62,H66,H67,K3,K5,I5,I6 item

    style EXEC fill:#f0fdf4,stroke:#22c55e,stroke-width:1.5px,color:#14532d
    style KNOW fill:#eff6ff,stroke:#3b82f6,stroke-width:1.5px,color:#1e3a8a
    style OPS fill:#f8fafc,stroke:#64748b,stroke-width:1.5px,color:#0f172a
```

---

## 7. Ghi chú ranh giới thiết kế & phạm vi (Slide 7)

| Hạng mục | Trạng thái / Quy ước |
|---|---|
| **Phạm vi sản phẩm** | `FR-01` đến `FR-61` (đã ánh xạ vào 8 nhóm chức năng Level 1 & 50 module Level 2) |
| **Phạm vi MVP** | Các FR mức Must trong [`01_SRS.md`](01_SRS.md); phạm vi Round 2 xem [plan](../planning/planandphancong.md) |
| **Phạm vi Future Roadmap** | `FR-62` (Auto Submission) và `FR-63` (Win Probability Prediction) tách khỏi cây MVP |
| **Bản chất tài liệu** | FDD trả lời câu hỏi *"Hệ thống cần làm những gì?"* (dựa trên SRS hiện tại); tách biệt với Use Case, Activity, Sequence, ERD và System Architecture |