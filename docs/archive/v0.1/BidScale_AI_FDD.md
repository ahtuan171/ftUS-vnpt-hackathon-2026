# BidScale AI – Functional Decomposition Diagram (FDD)

> Scale opportunities, not headcount.

Cây phân rã chức năng mô tả toàn bộ hệ thống BidScale cần làm gì, phân rã từ chức năng tổng quát xuống các chức năng con theo từng cấp độ, hướng đến MECE và bao phủ bộ Stakeholder Requirements đã duyệt.

Khác với Activity Diagram, cây phân rã không biểu diễn thứ tự thực hiện, mà biểu diễn quan hệ cha – con giữa các chức năng.

## 1. Level 0 & Level 1 – Overall Functional Decomposition

```mermaid
flowchart TB
    A["0. BidScale AI"]
    A --- B["1. Enterprise Management"]
    A --- C["2. Opportunity Management"]
    A --- D["3. Capability Assessment"]
    A --- E["4. Cross-tender Intelligence"]
    A --- F["5. Resource Optimization"]
    A --- G["6. Bid Execution & Quality Assurance"]
    A --- H["7. Continuous Learning"]
    A --- I["8. Administration & Analytics"]
```

Level 0: Entire system · Level 1: Eight functional groups.

## 2. Level 2 – Detailed Functional Decomposition Tree

```mermaid
flowchart LR
    A["0. BidScale AI"]
    A --- B["1. Enterprise Management"]
    A --- C["2. Opportunity Management"]
    A --- D["3. Capability Assessment"]
    A --- E["4. Cross-tender Intelligence"]
    A --- F["5. Resource Optimization"]
    A --- G["6. Bid Execution & Quality Assurance"]
    A --- H["7. Continuous Learning"]
    A --- I["8. Administration & Analytics"]
    B --- B1["1.1. Manage organization & workspace"]
    B --- B2["1.2. Manage users & permissions"]
    B --- B3["1.3. Manage company capabilities"]
    B --- B4["1.4. Manage internal documents & evidence"]
    B --- B5["1.5. Verify capability information"]
    B --- B6["1.6. Manage document versions & validity"]
    C --- C1["2.1. Discover & import tender opportunities"]
    C --- C2["2.2. Search, filter & track tenders"]
    C --- C3["2.3. Recommend relevant opportunities"]
    C --- C4["2.4. Extract tender requirements"]
    C --- C5["2.5. Classify & verify requirements"]
    C --- C6["2.6. Manage tender amendments"]
    D --- D1["3.1. Match requirements with capabilities"]
    D --- D2["3.2. Retrieve & validate evidence"]
    D --- D3["3.3. Identify capability gaps"]
    D --- D4["3.4. Recommend gap resolutions"]
    D --- D5["3.5. Assess contract delivery feasibility"]
    D --- D6["3.6. Recommend & approve Bid/No-bid"]
    E --- E1["4.1. Decompose requirements into tasks"]
    E --- E2["4.2. Identify similar requirements & tasks"]
    E --- E3["4.3. Validate cross-tender reusability"]
    E --- E4["4.4. Consolidate shared tasks"]
    E --- E5["4.5. Preserve tender-specific tasks"]
    E --- E6["4.6. Calculate workload & reuse benefits"]
    F --- F1["5.1. Configure available resources"]
    F --- F2["5.2. Estimate task effort & dependencies"]
    F --- F3["5.3. Calculate remaining capacity"]
    F --- F4["5.4. Optimize tender portfolio"]
    F --- F5["5.5. Simulate alternative scenarios"]
    F --- F6["5.6. Approve portfolio & allocate resources"]
    G --- G1["6.1. Automate standard tasks"]
    G --- G2["6.2. Route tasks to human specialists"]
    G --- G3["6.3. Track tasks, deadlines & actual effort"]
    G --- G4["6.4. Prepare & assemble bid documents"]
    G --- G5["6.5. Analyze costs & pricing scenarios"]
    G --- G6["6.6. Validate compliance & consistency"]
    G --- G7["6.7. Review & approve bid packages"]
    G --- G8["6.8. Export & track submissions"]
    H --- H1["7.1. Record bidding outcomes"]
    H --- H2["7.2. Analyze win–loss results"]
    H --- H3["7.3. Capture verified knowledge"]
    H --- H4["7.4. Retrieve & reuse historical knowledge"]
    H --- H5["7.5. Invalidate outdated knowledge"]
    H --- H6["7.6. Reassess future opportunities"]
    I --- I1["8.1. Monitor bidding performance"]
    I --- I2["8.2. Monitor resource utilization"]
    I --- I3["8.3. Measure productivity & business impact"]
    I --- I4["8.4. Manage notifications & collaboration"]
    I --- I5["8.5. Manage AI integrations & processing errors"]
    I --- I6["8.6. Manage data lifecycle & audit logs"]
```

## 3. Level 3 – Deep decomposition of core functions

Không nhất thiết phân rã Level 3 cho tất cả chức năng. Nên tập trung vào ba nhóm tạo nên USP của BidScale để technical team làm rõ logic nghiệp vụ.

### 3.1. Capability Assessment – BidExpand

```mermaid
flowchart LR
    A["3. Capability Assessment"] --- B["3.1. Capability Matching"]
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
```

**Objective:** Mở khóa thêm cơ hội bằng cách khai thác năng lực sẵn có hoặc tìm phương án bổ sung năng lực hợp lệ.

### 3.2. Cross-tender Intelligence – Core Innovation

```mermaid
flowchart LR
    A["4. Cross-tender Intelligence"] --- B["4.1. Task Decomposition"]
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
```

**Objective:** Chuyển đổi nhiều hồ sơ dự thầu độc lập thành một tập hợp công việc có thể xử lý chung, tránh lặp lại nguồn lực.

### 3.3. Resource & Portfolio Optimization

```mermaid
flowchart LR
    A["5. Resource Optimization"] --- B["5.1. Resource Configuration"]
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
```

**Objective:** Tối đa hóa số lượng hoặc giá trị gói thầu có thể theo đuổi trong giới hạn nguồn lực thực tế.

## 4. Mapping với Functional Requirements

| Functional group | Related FR | Product engine |
|---|---|---|
| 1. Enterprise Management | FR-01–10 | Foundation |
| 2. Opportunity Management | FR-11–17 | Expand |
| 3. Capability Assessment | FR-18–25, FR-30 | Expand |
| 4. Cross-tender Intelligence | FR-26, FR-31–35 | Scale |
| 5. Resource Optimization | FR-27–29, FR-36–38 | Scale |
| 6. Bid Execution & Quality | FR-39–52, FR-63 | Win |
| 7. Continuous Learning | FR-53–56, FR-43 | Learn |
| 8. Administration & Analytics | FR-57–62 | Supporting functions |

FR-64 (Win Probability Prediction) được giữ ở phạm vi phát triển tương lai, chưa đưa vào cây chức năng MVP. Một số FR xuyên suốt như explainability và authorization áp dụng cho nhiều nhánh. FR-63 cũng là chức năng tương lai, không phải tự động nộp thầu trong MVP.

## 5. Phạm vi ưu tiên phát triển MVP

| Functional group | MVP priority |
|---|---|
| 1. Enterprise Management | Essential foundation |
| 2. Opportunity Management | Upload & extraction first |
| 3. Capability Assessment | Core MVP |
| 4. Cross-tender Intelligence | Core differentiator |
| 5. Resource Optimization | Core differentiator |
| 6. Bid Execution & Quality | Core MVP |
| 7. Continuous Learning | Basic knowledge reuse |
| 8. Administration & Analytics | Minimum supporting features |

## 6. Phân biệt các diagram trong quá trình thiết kế

| Diagram | Mục đích | Câu hỏi trả lời |
|---|---|---|
| Functional Decomposition (FDD) | Phân rã chức năng | Hệ thống cần làm những gì? |
| Use Case Diagram | Actor và chức năng | Ai sử dụng chức năng nào? |
| Activity Diagram | Luồng nghiệp vụ | Các chức năng diễn ra theo thứ tự nào? |
| Sequence Diagram | Tương tác giữa các thành phần | Các thành phần giao tiếp với nhau ra sao? |
| EER / ERD | Mô hình dữ liệu | Hệ thống cần lưu những dữ liệu gì? |
| System Architecture | Kiến trúc triển khai | Hệ thống được xây dựng như thế nào? |

**Đề xuất:** Sử dụng tám nhánh Level 1 làm baseline cho FDD chính thức. Ba nhánh Capability Assessment, Cross-tender Intelligence và Resource Optimization cần được đặc tả sâu nhất vì trực tiếp tạo ra giá trị khác biệt của BidScale.

Đây là bản phân rã chức năng đề xuất dựa trên SRS hiện tại, chưa phải cấu trúc code, database hay navigation của ứng dụng.
