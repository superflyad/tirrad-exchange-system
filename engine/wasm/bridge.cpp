#include <cstdint>
#include <stdexcept>
#include <string>
#include <type_traits>
#include <variant>
#include <vector>

#include <emscripten/bind.h>

#include <tes/events.hpp>
#include <tes/matching_engine.hpp>
#include <tes/version.hpp>

namespace {

using emscripten::val;

constexpr std::int64_t kMaxPrice = 1'000'000;
constexpr std::int64_t kMaxQty = 10'000;
constexpr std::uint64_t kMaxOrderId = 64;

[[nodiscard]] std::int64_t decimal(const std::string& value, std::int64_t minimum, std::int64_t maximum) {
    if (value.empty() || value.size() > 16) throw std::invalid_argument("invalid decimal input");
    std::int64_t result = 0;
    for (const char digit : value) {
        if (digit < '0' || digit > '9') throw std::invalid_argument("invalid decimal input");
        result = result * 10 + (digit - '0');
        if (result > maximum) throw std::out_of_range("input exceeds playground limit");
    }
    if (result < minimum) throw std::out_of_range("input is below playground minimum");
    return result;
}

[[nodiscard]] tes::Side side_from_string(const std::string& side) {
    if (side == "BUY") return tes::Side::Bid;
    if (side == "SELL") return tes::Side::Ask;
    throw std::invalid_argument("side must be BUY or SELL");
}

[[nodiscard]] tes::TimeInForce tif_from_string(const std::string& tif) {
    if (tif == "GTC") return tes::TimeInForce::Gtc;
    if (tif == "IOC") return tes::TimeInForce::Ioc;
    if (tif == "FOK") return tes::TimeInForce::Fok;
    throw std::invalid_argument("time in force must be GTC, IOC, or FOK");
}

[[nodiscard]] const char* side_to_string(tes::Side side) {
    return side == tes::Side::Bid ? "BUY" : "SELL";
}

[[nodiscard]] const char* reason_to_string(tes::RejectReason reason) {
    switch (reason) {
        case tes::RejectReason::InvalidPrice: return "InvalidPrice";
        case tes::RejectReason::InvalidQuantity: return "InvalidQuantity";
        case tes::RejectReason::UnknownOrderId: return "UnknownOrderId";
        case tes::RejectReason::NoLiquidity: return "NoLiquidity";
        case tes::RejectReason::InsufficientCash: return "InsufficientCash";
        case tes::RejectReason::InsufficientPosition: return "InsufficientPosition";
        case tes::RejectReason::WrongAccount: return "WrongAccount";
        case tes::RejectReason::InsufficientBuyingPower: return "InsufficientBuyingPower";
        case tes::RejectReason::ShortSellingDisabled: return "ShortSellingDisabled";
        case tes::RejectReason::MarginRequirementFailed: return "MarginRequirementFailed";
        case tes::RejectReason::MaintenanceMarginBreached: return "MaintenanceMarginBreached";
        case tes::RejectReason::SymbolHalted: return "SymbolHalted";
        case tes::RejectReason::PriceBandViolation: return "PriceBandViolation";
        case tes::RejectReason::CircuitBreakerViolation: return "CircuitBreakerViolation";
        case tes::RejectReason::AuctionPriceOutOfBand: return "AuctionPriceOutOfBand";
    }
    throw std::logic_error("unknown rejection reason");
}

[[nodiscard]] val event_to_js(const tes::Event& event) {
    return std::visit([](const auto& item) -> val {
        using T = std::decay_t<decltype(item)>;
        val data = val::object();
        const char* type = nullptr;
        if constexpr (std::is_same_v<T, tes::OrderAccepted>) {
            type = "OrderAccepted";
            data.set("order_id", static_cast<double>(item.id));
            data.set("side", side_to_string(item.side));
            data.set("price", static_cast<double>(item.price.ticks));
            data.set("qty", static_cast<double>(item.qty.value));
            data.set("symbol", item.symbol);
        } else if constexpr (std::is_same_v<T, tes::OrderRejected>) {
            type = "OrderRejected";
            data.set("side", side_to_string(item.side));
            data.set("price", static_cast<double>(item.price.ticks));
            data.set("qty", static_cast<double>(item.qty.value));
            data.set("reason", reason_to_string(item.reason));
            data.set("symbol", item.symbol);
        } else if constexpr (std::is_same_v<T, tes::TradeExecuted>) {
            type = "TradeExecuted";
            data.set("price", static_cast<double>(item.price.ticks));
            data.set("qty", static_cast<double>(item.qty.value));
            data.set("maker_order_id", static_cast<double>(item.maker_id));
            data.set("taker_order_id", static_cast<double>(item.taker_id));
            data.set("symbol", item.symbol);
        } else if constexpr (std::is_same_v<T, tes::OrderPartiallyFilled>) {
            type = "OrderPartiallyFilled";
            data.set("order_id", static_cast<double>(item.id));
            data.set("last_fill_qty", static_cast<double>(item.last_fill_qty.value));
            data.set("remaining_qty", static_cast<double>(item.remaining_qty.value));
            data.set("symbol", item.symbol);
        } else if constexpr (std::is_same_v<T, tes::OrderFilled>) {
            type = "OrderFilled";
            data.set("order_id", static_cast<double>(item.id));
            data.set("last_fill_qty", static_cast<double>(item.last_fill_qty.value));
            data.set("symbol", item.symbol);
        } else if constexpr (std::is_same_v<T, tes::OrderExpired>) {
            type = "OrderExpired";
            data.set("order_id", static_cast<double>(item.id));
            data.set("symbol", item.symbol);
        } else if constexpr (std::is_same_v<T, tes::OrderCanceled>) {
            type = "OrderCanceled";
            data.set("order_id", static_cast<double>(item.id));
            data.set("symbol", item.symbol);
        } else if constexpr (std::is_same_v<T, tes::CancelRejected>) {
            type = "CancelRejected";
            data.set("order_id", static_cast<double>(item.id));
            data.set("reason", reason_to_string(item.reason));
            data.set("symbol", item.symbol);
        } else if constexpr (std::is_same_v<T, tes::TopOfBook>) {
            type = "TopOfBook";
            data.set("best_bid", item.best_bid ? val(static_cast<double>(item.best_bid->ticks)) : val::null());
            data.set("best_ask", item.best_ask ? val(static_cast<double>(item.best_ask->ticks)) : val::null());
            data.set("symbol", item.symbol);
        } else {
            throw std::logic_error("playground received an unsupported event");
        }
        val result = val::object();
        result.set("type", type);
        result.set("data", data);
        return result;
    }, event);
}

[[nodiscard]] val events_to_js(const std::vector<tes::Event>& events) {
    val result = val::array();
    for (const auto& event : events) result.call<void>("push", event_to_js(event));
    return result;
}

class Exchange {
public:
    [[nodiscard]] val submit_limit(const std::string& side, const std::string& price,
                                   const std::string& qty, const std::string& tif) {
        return events_to_js(engine_.place_limit_order(
            side_from_string(side),
            tes::Price{decimal(price, 1, kMaxPrice)},
            tes::Qty{decimal(qty, 1, kMaxQty)},
            tif_from_string(tif)));
    }

    [[nodiscard]] val submit_market(const std::string& side, const std::string& qty) {
        return events_to_js(engine_.place_market_order(
            side_from_string(side), tes::Qty{decimal(qty, 1, kMaxQty)}));
    }

    [[nodiscard]] val cancel(const std::string& order_id) {
        return events_to_js(engine_.cancel(
            static_cast<tes::OrderId>(decimal(order_id, 1, kMaxOrderId))));
    }

    [[nodiscard]] val snapshot() const {
        val result = val::object();
        val bids = val::array();
        val asks = val::array();
        const auto depth = engine_.depth(8);
        for (const auto& level : depth.bids) {
            val row = val::object();
            row.set("price", static_cast<double>(level.price.ticks));
            row.set("qty", static_cast<double>(level.qty.value));
            bids.call<void>("push", row);
        }
        for (const auto& level : depth.asks) {
            val row = val::object();
            row.set("price", static_cast<double>(level.price.ticks));
            row.set("qty", static_cast<double>(level.qty.value));
            asks.call<void>("push", row);
        }
        result.set("bids", bids);
        result.set("asks", asks);
        result.set("sequence", static_cast<double>(engine_.sequence_number()));
        return result;
    }

private:
    tes::MatchingEngine engine_;
};

}  // namespace

EMSCRIPTEN_BINDINGS(tes_playground) {
    emscripten::class_<Exchange>("Exchange")
        .constructor<>()
        .function("submitLimit", &Exchange::submit_limit)
        .function("submitMarket", &Exchange::submit_market)
        .function("cancel", &Exchange::cancel)
        .function("snapshot", &Exchange::snapshot);
    emscripten::function("engineVersion", &tes::version_string);
}
