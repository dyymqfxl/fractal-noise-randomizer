// Original panel: Fractal Noise Randomizer by Codex
(function (host) {
    var effectName = "ADBE Fractal Noise";
    var title = "分形噪波随机器";
    var fields = [
        ["分形类型", "0001", "menu", 17],
        ["杂色类型", "0002", "menu", 4],
        ["对比度", "0004", "delta", 100],
        ["亮度", "0005", "delta", 75],
        ["旋转", "0008", "delta", 180],
        ["缩放", "0010", "scale", 4],
        ["复杂度", "0015", "delta", 3],
        ["子影响 (%)", "0017", "delta", 45],
        ["子缩放", "0018", "scale", 3],
        ["子旋转", "0019", "delta", 180]
    ];

    function parameter(effect, suffix) {
        return effect.property(effectName + "-" + suffix);
    }

    function findEffects(layers) {
        var found = [];
        for (var i = 0; i < layers.length; i++) {
            var layer = layers[i];
            var effects = layer.property("ADBE Effect Parade");
            if (!effects) continue;
            var selected = {};
            var restrict = false;
            var properties = layer.selectedProperties;
            for (var p = 0; p < properties.length; p++) {
                var item = properties[p];
                while (item && item.matchName !== effectName) item = item.parentProperty;
                if (item) {
                    selected[item.propertyIndex] = true;
                    restrict = true;
                }
            }
            for (var j = 1; j <= effects.numProperties; j++) {
                var effect = effects.property(j);
                if (effect.matchName === effectName && (!restrict || selected[j])) {
                    found.push({ effect: effect, locked: layer.locked });
                }
            }
        }
        return found;
    }

    function vary(prop, field, strength) {
        if (!prop || prop.numKeys > 0 || prop.expressionEnabled) return -1;
        var value = prop.value;
        if (typeof value !== "number") return -1;
        var kind = field[2];
        var span = field[3];
        var min = prop.hasMin ? prop.minValue : -Infinity;
        var max = prop.hasMax ? prop.maxValue : Infinity;
        var next;
        if (kind === "menu") {
            if (Math.random() >= strength) return 0;
            var first = min > 0 && isFinite(min) ? Math.ceil(min) : 1;
            var last = isFinite(max) ? Math.floor(max) : span;
            if (first >= last) return 0;
            if (value >= first && value <= last) {
                next = first + Math.floor(Math.random() * (last - first));
                if (next >= value) next++;
            } else {
                next = first + Math.floor(Math.random() * (last - first + 1));
            }
        } else {
            var direction = (2 * Math.random() - 1) * strength;
            next = kind === "scale" ? value * Math.pow(span, direction) : value + span * direction;
        }
        next = Math.max(min, Math.min(max, next));
        if (next === value) return 0;
        prop.setValue(next);
        return 1;
    }

    function run(comp, enabled, percent) {
        var found = findEffects(comp.selectedLayers);
        var added = null;
        var changed = 0;
        var skipped = 0;
        var touched = 0;
        app.beginUndoGroup(title);
        try {
            if (!found.length) {
                added = comp.layers.addSolid([0.5, 0.5, 0.5], "分形噪波", comp.width,
                    comp.height, comp.pixelAspect, comp.duration);
                found.push({ effect: added.property("ADBE Effect Parade").addProperty(effectName), locked: false });
            }
            for (var i = 0; i < found.length && percent > 0; i++) {
                if (found[i].locked) {
                    skipped++;
                    continue;
                }
                var effect = found[i].effect;
                var effectChanged = false;
                for (var j = 0; j < fields.length; j++) {
                    if (!enabled[j]) continue;
                    var field = fields[j];
                    var suffixes = [field[1]];
                    if (field[1] === "0010") {
                        var uniform = parameter(effect, "0009");
                        if (uniform && !uniform.value) suffixes = ["0011", "0012"];
                    }
                    for (var k = 0; k < suffixes.length; k++) {
                        var result;
                        try {
                            result = vary(parameter(effect, suffixes[k]), field, percent / 100);
                        } catch (error) {
                            result = -1;
                        }
                        if (result < 0) skipped++;
                        if (result > 0) {
                            changed++;
                            effectChanged = true;
                        }
                    }
                }
                if (effectChanged) touched++;
            }
            if (added) {
                var selectedLayers = comp.selectedLayers;
                for (var n = 0; n < selectedLayers.length; n++) selectedLayers[n].selected = false;
                added.selected = true;
            }
        } catch (error) {
            if (added) {
                var footage = added.source;
                added.remove();
                if (footage && !footage.usedIn.length) footage.remove();
            }
            throw error;
        } finally {
            app.endUndoGroup();
        }
        return (added ? "已生成" : "更新 " + touched + " 个效果") + "，改动 " + changed +
            " 项" + (skipped ? "，略过 " + skipped + " 项" : "。");
    }

    var panel = host instanceof Panel ? host : new Window("palette", title, undefined, { resizeable: true });
    panel.orientation = "column";
    panel.alignChildren = ["fill", "top"];
    panel.margins = 12;
    panel.spacing = 9;

    var strengthRow = panel.add("group");
    strengthRow.add("statictext", undefined, "随机强度");
    var slider = strengthRow.add("slider", undefined, 40, 0, 100);
    slider.alignment = ["fill", "center"];
    slider.minimumSize.width = 72;
    var percent = strengthRow.add("statictext", undefined, "40%");
    percent.characters = 5;
    slider.onChanging = slider.onChange = function () {
        percent.text = Math.round(slider.value) + "%";
    };

    var options = panel.add("panel", undefined, "随机参数");
    options.orientation = "row";
    options.alignChildren = ["fill", "top"];
    options.margins = 10;
    var columns = [options.add("group"), options.add("group")];
    for (var c = 0; c < columns.length; c++) {
        columns[c].orientation = "column";
        columns[c].alignChildren = ["left", "center"];
    }
    var checks = [];
    for (var i = 0; i < fields.length; i++) {
        var check = columns[i % 2].add("checkbox", undefined, fields[i][0]);
        check.value = i >= 2;
        checks.push(check);
    }

    var button = panel.add("button", undefined, "生成 / 随机化");
    var status = panel.add("statictext", undefined, "请选择合成。", { truncate: "end" });
    status.preferredSize.width = 245;
    button.onClick = function () {
        var comp = app.project && app.project.activeItem;
        if (!(comp instanceof CompItem)) {
            status.text = "请先打开一个合成。";
            return;
        }
        var enabled = [];
        for (var i = 0; i < checks.length; i++) enabled.push(checks[i].value);
        try {
            status.text = run(comp, enabled, Math.round(slider.value));
        } catch (error) {
            status.text = "操作失败，请查看提示。";
            alert(title + "\n" + error.toString());
        }
    };
    panel.onResizing = panel.onResize = function () { this.layout.resize(); };
    panel.layout.layout(true);
    if (panel instanceof Window) {
        panel.center();
        panel.show();
    }
}(this));
